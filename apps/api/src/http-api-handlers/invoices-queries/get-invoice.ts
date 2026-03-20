import { CqrsApi } from '@cqrs-micro/contracts'
import { HttpApiBuilder } from '@effect/platform'
import * as Headers from '@effect/platform/Headers'
import * as SqlClient from '@effect/sql/SqlClient'
import { Effect } from 'effect'
import { handleError } from '../../http/error-handler.js'
import { etagHeader } from '../../http/version.js'
import { jsonResponse } from '../common.js'

export const getInvoiceHandler = HttpApiBuilder.handler(CqrsApi, 'invoicesQueries', 'getInvoice', ({ path }) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient
    const invoices = yield* sql`SELECT * FROM read_model.invoices WHERE id = ${path.id}`
    if (invoices.length === 0) {
      return yield* jsonResponse({ error: 'Not Found' }, 404)
    }
    const invoice = invoices[0]
    const lines = yield* sql`SELECT * FROM read_model.invoice_lines WHERE invoice_id = ${path.id} ORDER BY id`
    const version = invoice.version as number
    return yield* jsonResponse(
      { ...invoice, lines },
      200,
      Headers.fromInput({ etag: etagHeader(version) }),
    )
  }).pipe(Effect.catchAll(handleError)),
)
