import { HttpApiBuilder } from '@effect/platform'
import * as Headers from '@effect/platform/Headers'
import * as SqlClient from '@effect/sql/SqlClient'
import { Order, OrderCommands, forOrder, generateId } from '@cqrs-micro/core'
import { AddLineBody, CancelOrderBody, CqrsApi, CreateOrderBody, ShipOrderBody } from '@cqrs-micro/contracts'
import { Effect } from 'effect'
import { executeCreate, executeUpdate } from '../command-handler.js'
import { handleError } from '../http/error-handler.js'
import { etagHeader, requireIfMatchHeader } from '../http/version.js'
import { commandResultResponse, decodeJsonBody, jsonResponse } from './common.js'

export const ordersCommandsGroupLive = HttpApiBuilder.group(CqrsApi, 'ordersCommands', (handlers) =>
  handlers
    .handleRaw('createOrder', ({ request }) =>
      Effect.gen(function* () {
        const body = yield* decodeJsonBody(request, CreateOrderBody)
        const orderId = yield* generateId
        const streamId = forOrder(orderId)
        const command = new OrderCommands.CreateOrder({
          orderId,
          customerId: body.customerId,
          orderNumber: body.orderNumber,
        })
        const result = yield* executeCreate({
          streamId,
          command,
          initialState: Order.initialState,
          decide: Order.decide,
        })
        return commandResultResponse(result)
      }).pipe(Effect.catchAll(handleError)),
    )
    .handleRaw('addOrderLine', ({ request, path, headers }) =>
      Effect.gen(function* () {
        const body = yield* decodeJsonBody(request, AddLineBody)
        const ifMatchVersion = yield* requireIfMatchHeader(headers['if-match'])
        const lineId = yield* generateId
        const streamId = forOrder(path.id)
        const command = new OrderCommands.AddLine({
          lineId,
          productId: body.productId,
          productName: body.productName,
          quantity: body.quantity,
          unitPrice: body.unitPrice,
        })
        const result = yield* executeUpdate({
          streamId,
          ifMatchVersion,
          command,
          initialState: Order.initialState,
          evolve: Order.evolve,
          decide: Order.decide,
        })
        return commandResultResponse(result)
      }).pipe(Effect.catchAll(handleError)),
    )
    .handleRaw('confirmOrder', ({ path, headers }) =>
      Effect.gen(function* () {
        const ifMatchVersion = yield* requireIfMatchHeader(headers['if-match'])
        const streamId = forOrder(path.id)
        const command = new OrderCommands.Confirm({})
        const result = yield* executeUpdate({
          streamId,
          ifMatchVersion,
          command,
          initialState: Order.initialState,
          evolve: Order.evolve,
          decide: Order.decide,
        })
        return commandResultResponse(result)
      }).pipe(Effect.catchAll(handleError)),
    )
    .handleRaw('shipOrder', ({ request, path, headers }) =>
      Effect.gen(function* () {
        const body = yield* decodeJsonBody(request, ShipOrderBody)
        const ifMatchVersion = yield* requireIfMatchHeader(headers['if-match'])
        const streamId = forOrder(path.id)
        const command = new OrderCommands.Ship({ trackingNumber: body.trackingNumber })
        const result = yield* executeUpdate({
          streamId,
          ifMatchVersion,
          command,
          initialState: Order.initialState,
          evolve: Order.evolve,
          decide: Order.decide,
        })
        return commandResultResponse(result)
      }).pipe(Effect.catchAll(handleError)),
    )
    .handleRaw('cancelOrder', ({ request, path, headers }) =>
      Effect.gen(function* () {
        const body = yield* decodeJsonBody(request, CancelOrderBody)
        const ifMatchVersion = yield* requireIfMatchHeader(headers['if-match'])
        const streamId = forOrder(path.id)
        const command = new OrderCommands.Cancel({ reason: body.reason })
        const result = yield* executeUpdate({
          streamId,
          ifMatchVersion,
          command,
          initialState: Order.initialState,
          evolve: Order.evolve,
          decide: Order.decide,
        })
        return commandResultResponse(result)
      }).pipe(Effect.catchAll(handleError)),
    ),
)

export const ordersQueriesGroupLive = HttpApiBuilder.group(CqrsApi, 'ordersQueries', (handlers) =>
  handlers
    .handleRaw('getOrder', ({ path }) =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient
        const orders = yield* sql`SELECT * FROM orders WHERE id = ${path.id}`
        if (orders.length === 0) {
          return jsonResponse({ error: 'Not Found' }, 404)
        }
        const order = orders[0]
        const lines = yield* sql`SELECT * FROM order_lines WHERE order_id = ${path.id} ORDER BY id`
        const version = order.version as number
        return jsonResponse(
          { ...order, lines },
          200,
          Headers.fromInput({ etag: etagHeader(version) }),
        )
      }).pipe(Effect.catchAll(handleError)),
    )
    .handleRaw('listOrders', ({ urlParams }) =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient
        const status = urlParams.status
        const limit = urlParams.limit ?? 20
        const offset = urlParams.offset ?? 0

        const items = status
          ? yield* sql`SELECT * FROM orders WHERE status = ${status} ORDER BY created_at DESC LIMIT ${limit} OFFSET ${offset}`
          : yield* sql`SELECT * FROM orders ORDER BY created_at DESC LIMIT ${limit} OFFSET ${offset}`

        const countResult = status
          ? yield* sql`SELECT count(*)::int as total FROM orders WHERE status = ${status}`
          : yield* sql`SELECT count(*)::int as total FROM orders`

        const total = countResult[0]?.total ?? 0
        return jsonResponse({ items, total }, 200)
      }).pipe(Effect.catchAll(handleError)),
    ),
)
