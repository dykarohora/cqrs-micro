import { CqrsApi, InvoiceLine, InvoiceSummary, NotFoundError } from '@cqrs-micro/contracts'
import { HttpApiBuilder } from '@effect/platform'
import * as Headers from '@effect/platform/Headers'
import * as HttpServerResponse from '@effect/platform/HttpServerResponse'
import { SqlClient, SqlSchema } from '@effect/sql'
import { Effect, Option, Schema } from 'effect'
import { etagHeader } from '../../http/version.js'

export const getInvoiceHandler = HttpApiBuilder.handler(CqrsApi, 'invoicesQueries', 'getInvoice', ({ path }) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient

    const queryInvoice = SqlSchema.findOne({
      Request: Schema.Struct({ id: Schema.String }),
      Result: InvoiceSummary,
      execute: ({ id }) => sql`SELECT * FROM read_model.invoices WHERE id = ${id}`,
    })

    const queryLines = SqlSchema.findAll({
      Request: Schema.Struct({ invoiceId: Schema.String }),
      Result: InvoiceLine,
      execute: ({ invoiceId }) =>
        sql`SELECT * FROM read_model.invoice_lines WHERE invoice_id = ${invoiceId} ORDER BY id`,
    })

    const maybeInvoice = yield* queryInvoice({ id: path.id })
    if (Option.isNone(maybeInvoice)) {
      return yield* Effect.fail(new NotFoundError())
    }
    const invoice = maybeInvoice.value
    const lines = yield* queryLines({ invoiceId: path.id })
    return yield* HttpServerResponse.json(
      { ...invoice, lines },
      {
        status: 200,
        headers: Headers.fromInput({ etag: etagHeader(invoice.version) }),
      },
    )
  }).pipe(
    Effect.catchTag('SqlError', (e) => Effect.die(e)),
    Effect.catchTag('ParseError', (e) => Effect.die(e)),
    Effect.catchTag('HttpBodyError', (e) => Effect.die(e)),
  ),
)
