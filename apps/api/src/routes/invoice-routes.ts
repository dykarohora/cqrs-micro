import { Effect, Option, Schema } from 'effect'
import * as HttpRouter from '@effect/platform/HttpRouter'
import * as HttpServerRequest from '@effect/platform/HttpServerRequest'
import * as HttpServerResponse from '@effect/platform/HttpServerResponse'
import * as Headers from '@effect/platform/Headers'
import * as SqlClient from '@effect/sql/SqlClient'
import {
  Invoice,
  InvoiceCommands,
  InvoiceEvents,
  forInvoice,
  generateId,
} from '@cqrs-micro/core'
import { executeCreate, executeUpdate } from '../command-handler.js'
import { parseIfMatch, etagHeader, VersionRequiredError } from '../http/version.js'
import { handleError } from '../http/error-handler.js'

const requireIfMatch = (req: HttpServerRequest.HttpServerRequest) => {
  const header = Option.getOrUndefined(Headers.get(req.headers, 'if-match'))
  const version = parseIfMatch(header)
  if (version === undefined) return Effect.fail(new VersionRequiredError())
  return Effect.succeed(version)
}

const commandResult = (result: { streamId: string; version: number }) =>
  HttpServerResponse.json(
    { streamId: result.streamId, version: result.version },
    { status: 201, headers: Headers.fromInput({ etag: etagHeader(result.version) }) },
  )

const IssueBody = Schema.Struct({
  orderId: Schema.String,
  invoiceNumber: Schema.String,
  lines: Schema.NonEmptyArray(InvoiceEvents.InvoiceLineSchema),
  currency: Schema.String,
  dueDate: Schema.String,
})

const PayBody = Schema.Struct({
  amount: Schema.Number.pipe(Schema.greaterThan(0)),
})

const VoidBody = Schema.Struct({
  reason: Schema.String,
})

export const invoiceRoutes = HttpRouter.empty.pipe(
  // POST / → Issue
  HttpRouter.post(
    '/',
    Effect.gen(function* () {
      const req = yield* HttpServerRequest.HttpServerRequest
      const body = yield* Effect.flatMap(req.json, Schema.decodeUnknown(IssueBody))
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
      return yield* commandResult(result)
    }).pipe(Effect.catchAll(handleError)),
  ),

  // POST /:id/pay → Pay
  HttpRouter.post(
    '/:id/pay',
    Effect.gen(function* () {
      const req = yield* HttpServerRequest.HttpServerRequest
      const { id } = yield* HttpRouter.params
      const ifMatchVersion = yield* requireIfMatch(req)
      const body = yield* Effect.flatMap(req.json, Schema.decodeUnknown(PayBody))
      const streamId = forInvoice(id!)
      const command = new InvoiceCommands.Pay({ amount: body.amount })
      const result = yield* executeUpdate({
        streamId,
        ifMatchVersion,
        command,
        initialState: Invoice.initialState,
        evolve: Invoice.evolve,
        decide: Invoice.decide,
      })
      return yield* commandResult(result)
    }).pipe(Effect.catchAll(handleError)),
  ),

  // POST /:id/void → Void
  HttpRouter.post(
    '/:id/void',
    Effect.gen(function* () {
      const req = yield* HttpServerRequest.HttpServerRequest
      const { id } = yield* HttpRouter.params
      const ifMatchVersion = yield* requireIfMatch(req)
      const body = yield* Effect.flatMap(req.json, Schema.decodeUnknown(VoidBody))
      const streamId = forInvoice(id!)
      const command = new InvoiceCommands.Void({ reason: body.reason })
      const result = yield* executeUpdate({
        streamId,
        ifMatchVersion,
        command,
        initialState: Invoice.initialState,
        evolve: Invoice.evolve,
        decide: Invoice.decide,
      })
      return yield* commandResult(result)
    }).pipe(Effect.catchAll(handleError)),
  ),

  // GET /:id → Invoice detail
  HttpRouter.get(
    '/:id',
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient
      const { id } = yield* HttpRouter.params
      const invoices = yield* sql`SELECT * FROM invoices WHERE id = ${id!}`
      if (invoices.length === 0) {
        return yield* HttpServerResponse.json({ error: 'Not Found' }, { status: 404 })
      }
      const invoice = invoices[0]
      const lines = yield* sql`SELECT * FROM invoice_lines WHERE invoice_id = ${id!} ORDER BY id`
      const version = invoice.version as number
      return yield* HttpServerResponse.json(
        { ...invoice, lines },
        { status: 200, headers: Headers.fromInput({ etag: etagHeader(version) }) },
      )
    }).pipe(Effect.catchAll(handleError)),
  ),

  // GET / → Invoice list
  HttpRouter.get(
    '/',
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient
      const searchParams = yield* HttpServerRequest.ParsedSearchParams
      const status = searchParams.status as string | undefined
      const limit = Number(searchParams.limit) || 20
      const offset = Number(searchParams.offset) || 0

      const items = status
        ? yield* sql`SELECT * FROM invoices WHERE status = ${status} ORDER BY created_at DESC LIMIT ${limit} OFFSET ${offset}`
        : yield* sql`SELECT * FROM invoices ORDER BY created_at DESC LIMIT ${limit} OFFSET ${offset}`

      const countResult = status
        ? yield* sql`SELECT count(*)::int as total FROM invoices WHERE status = ${status}`
        : yield* sql`SELECT count(*)::int as total FROM invoices`

      const total = countResult[0]?.total ?? 0
      return yield* HttpServerResponse.json({ items, total }, { status: 200 })
    }).pipe(Effect.catchAll(handleError)),
  ),
)
