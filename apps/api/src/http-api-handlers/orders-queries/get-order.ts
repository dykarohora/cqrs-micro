import { CqrsApi, NotFoundError, OrderLine, OrderSummary } from '@cqrs-micro/contracts'
import { HttpApiBuilder } from '@effect/platform'
import * as Headers from '@effect/platform/Headers'
import * as HttpServerResponse from '@effect/platform/HttpServerResponse'
import { SqlClient, SqlSchema } from '@effect/sql'
import { Effect, Option, Schema } from 'effect'
import { etagHeader } from '../../http/version.js'

export const getOrderHandler = HttpApiBuilder.handler(CqrsApi, 'ordersQueries', 'getOrder', ({ path }) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient

    const queryOrder = SqlSchema.findOne({
      Request: Schema.Struct({ id: Schema.String }),
      Result: OrderSummary,
      execute: ({ id }) => sql`SELECT * FROM read_model.orders WHERE id = ${id}`,
    })

    const queryLines = SqlSchema.findAll({
      Request: Schema.Struct({ orderId: Schema.String }),
      Result: OrderLine,
      execute: ({ orderId }) => sql`SELECT * FROM read_model.order_lines WHERE order_id = ${orderId} ORDER BY id`,
    })

    const maybeOrder = yield* queryOrder({ id: path.id })
    if (Option.isNone(maybeOrder)) {
      return yield* Effect.fail(new NotFoundError())
    }
    const order = maybeOrder.value
    const lines = yield* queryLines({ orderId: path.id })
    return yield* HttpServerResponse.json(
      { ...order, lines },
      {
        status: 200,
        headers: Headers.fromInput({ etag: etagHeader(order.version) }),
      },
    )
  }).pipe(
    Effect.catchTag('SqlError', (e) => Effect.die(e)),
    Effect.catchTag('ParseError', (e) => Effect.die(e)),
    Effect.catchTag('HttpBodyError', (e) => Effect.die(e)),
  ),
)
