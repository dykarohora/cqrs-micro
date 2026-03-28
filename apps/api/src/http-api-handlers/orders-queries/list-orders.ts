import { CqrsApi, OrderSummary } from '@cqrs-micro/contracts'
import { HttpApiBuilder } from '@effect/platform'
import { SqlClient, SqlSchema } from '@effect/sql'
import { Effect, Schema } from 'effect'

export const listOrdersHandler = HttpApiBuilder.handler(CqrsApi, 'ordersQueries', 'listOrders', ({ urlParams }) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient

    const queryOrders = SqlSchema.findAll({
      Request: Schema.Struct({
        status: Schema.optional(Schema.String),
        limit: Schema.Number,
        offset: Schema.Number,
      }),
      Result: OrderSummary,
      execute: ({ status, limit, offset }) =>
        status
          ? sql`SELECT * FROM read_model.orders WHERE status = ${status} ORDER BY created_at DESC LIMIT ${limit} OFFSET ${offset}`
          : sql`SELECT * FROM read_model.orders ORDER BY created_at DESC LIMIT ${limit} OFFSET ${offset}`,
    })

    const status = urlParams.status
    const limit = urlParams.limit ?? 20
    const offset = urlParams.offset ?? 0

    const items = yield* queryOrders({ status, limit, offset })

    const countResult = status
      ? yield* sql<{
          readonly total: number
        }>`SELECT count(*)::int as total FROM read_model.orders WHERE status = ${status}`
      : yield* sql<{ readonly total: number }>`SELECT count(*)::int as total FROM read_model.orders`

    return { items, total: countResult[0]?.total ?? 0 }
  }).pipe(Effect.orDie),
)
