import { CqrsApi } from '@cqrs-micro/contracts'
import { HttpApiBuilder } from '@effect/platform'
import * as Headers from '@effect/platform/Headers'
import * as SqlClient from '@effect/sql/SqlClient'
import { Effect } from 'effect'
import { handleError } from '../../http/error-handler.js'
import { etagHeader } from '../../http/version.js'
import { jsonResponse } from '../common.js'

export const getOrderHandler = HttpApiBuilder.handler(CqrsApi, 'ordersQueries', 'getOrder', ({ path }) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient
    const orders = yield* sql`SELECT * FROM read_model.orders WHERE id = ${path.id}`
    if (orders.length === 0) {
      return yield* jsonResponse({ error: 'Not Found' }, 404)
    }
    const order = orders[0]
    const lines = yield* sql`SELECT * FROM read_model.order_lines WHERE order_id = ${path.id} ORDER BY id`
    const version = order.version as number
    return yield* jsonResponse(
      { ...order, lines },
      200,
      Headers.fromInput({ etag: etagHeader(version) }),
    )
  }).pipe(Effect.catchAll(handleError)),
)
