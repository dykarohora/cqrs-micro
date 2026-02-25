import { HttpApiBuilder } from '@effect/platform'
import * as Headers from '@effect/platform/Headers'
import * as SqlClient from '@effect/sql/SqlClient'
import { Invoice, InvoiceCommands, forInvoice, generateId } from '@cqrs-micro/core'
import { CqrsApi, IssueInvoiceBody, PayInvoiceBody, VoidInvoiceBody } from '@cqrs-micro/contracts'
import { Effect } from 'effect'
import { executeCreate, executeUpdate } from '../command-handler.js'
import { handleError } from '../http/error-handler.js'
import { etagHeader, requireIfMatchHeader } from '../http/version.js'
import { commandResultResponse, decodeJsonBody, jsonResponse } from './common.js'

export const invoicesCommandsGroupLive = HttpApiBuilder.group(CqrsApi, 'invoicesCommands', (handlers) =>
  handlers
    .handleRaw('issueInvoice', ({ request }) =>
      Effect.gen(function* () {
        const body = yield* decodeJsonBody(request, IssueInvoiceBody)
        const invoiceId = yield* generateId
        const streamId = forInvoice(invoiceId)
        const command = new InvoiceCommands.Issue({
          invoiceId,
          orderId: body.orderId,
          invoiceNumber: body.invoiceNumber,
          lines: body.lines,
          currency: body.currency,
          dueDate: body.dueDate,
        })
        const result = yield* executeCreate({
          streamId,
          command,
          initialState: Invoice.initialState,
          decide: Invoice.decide,
        })
        return commandResultResponse(result)
      }).pipe(Effect.catchAll(handleError)),
    )
    .handleRaw('payInvoice', ({ request, path, headers }) =>
      Effect.gen(function* () {
        const body = yield* decodeJsonBody(request, PayInvoiceBody)
        const ifMatchVersion = yield* requireIfMatchHeader(headers['if-match'])
        const streamId = forInvoice(path.id)
        const command = new InvoiceCommands.Pay({ amount: body.amount })
        const result = yield* executeUpdate({
          streamId,
          ifMatchVersion,
          command,
          initialState: Invoice.initialState,
          evolve: Invoice.evolve,
          decide: Invoice.decide,
        })
        return commandResultResponse(result)
      }).pipe(Effect.catchAll(handleError)),
    )
    .handleRaw('voidInvoice', ({ request, path, headers }) =>
      Effect.gen(function* () {
        const body = yield* decodeJsonBody(request, VoidInvoiceBody)
        const ifMatchVersion = yield* requireIfMatchHeader(headers['if-match'])
        const streamId = forInvoice(path.id)
        const command = new InvoiceCommands.Void({ reason: body.reason })
        const result = yield* executeUpdate({
          streamId,
          ifMatchVersion,
          command,
          initialState: Invoice.initialState,
          evolve: Invoice.evolve,
          decide: Invoice.decide,
        })
        return commandResultResponse(result)
      }).pipe(Effect.catchAll(handleError)),
    ),
)

export const invoicesQueriesGroupLive = HttpApiBuilder.group(CqrsApi, 'invoicesQueries', (handlers) =>
  handlers
    .handleRaw('getInvoice', ({ path }) =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient
        const invoices = yield* sql`SELECT * FROM invoices WHERE id = ${path.id}`
        if (invoices.length === 0) {
          return jsonResponse({ error: 'Not Found' }, 404)
        }
        const invoice = invoices[0]
        const lines = yield* sql`SELECT * FROM invoice_lines WHERE invoice_id = ${path.id} ORDER BY id`
        const version = invoice.version as number
        return jsonResponse(
          { ...invoice, lines },
          200,
          Headers.fromInput({ etag: etagHeader(version) }),
        )
      }).pipe(Effect.catchAll(handleError)),
    )
    .handleRaw('listInvoices', ({ urlParams }) =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient
        const status = urlParams.status
        const limit = urlParams.limit ?? 20
        const offset = urlParams.offset ?? 0

        const items = status
          ? yield* sql`SELECT * FROM invoices WHERE status = ${status} ORDER BY created_at DESC LIMIT ${limit} OFFSET ${offset}`
          : yield* sql`SELECT * FROM invoices ORDER BY created_at DESC LIMIT ${limit} OFFSET ${offset}`

        const countResult = status
          ? yield* sql`SELECT count(*)::int as total FROM invoices WHERE status = ${status}`
          : yield* sql`SELECT count(*)::int as total FROM invoices`

        const total = countResult[0]?.total ?? 0
        return jsonResponse({ items, total }, 200)
      }).pipe(Effect.catchAll(handleError)),
    ),
)
