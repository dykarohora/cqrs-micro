import { CqrsApi, InvoiceSummary } from '@cqrs-micro/contracts'
import { HttpApiBuilder } from '@effect/platform'
import { SqlClient, SqlSchema } from '@effect/sql'
import { Effect, Schema } from 'effect'

export const listInvoicesHandler = HttpApiBuilder.handler(CqrsApi, 'invoicesQueries', 'listInvoices', ({ urlParams }) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient

    const queryInvoices = SqlSchema.findAll({
      Request: Schema.Struct({
        status: Schema.optional(Schema.String),
        limit: Schema.Number,
        offset: Schema.Number,
      }),
      Result: InvoiceSummary,
      execute: ({ status, limit, offset }) =>
        status
          ? sql`SELECT * FROM read_model.invoices WHERE status = ${status} ORDER BY created_at DESC LIMIT ${limit} OFFSET ${offset}`
          : sql`SELECT * FROM read_model.invoices ORDER BY created_at DESC LIMIT ${limit} OFFSET ${offset}`,
    })

    const status = urlParams.status
    const limit = urlParams.limit ?? 20
    const offset = urlParams.offset ?? 0

    const items = yield* queryInvoices({ status, limit, offset })

    const countResult = status
      ? yield* sql<{
          readonly total: number
        }>`SELECT count(*)::int as total FROM read_model.invoices WHERE status = ${status}`
      : yield* sql<{ readonly total: number }>`SELECT count(*)::int as total FROM read_model.invoices`

    return { items, total: countResult[0]?.total ?? 0 }
  }).pipe(Effect.orDie),
)
