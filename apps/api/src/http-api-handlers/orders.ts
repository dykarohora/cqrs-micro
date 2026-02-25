import { HttpApiBuilder } from '@effect/platform'
import * as Headers from '@effect/platform/Headers'
import * as SqlClient from '@effect/sql/SqlClient'
import { Order, OrderCommands, forOrder, generateId } from '@cqrs-micro/core'
import { CqrsApi } from '@cqrs-micro/contracts'
import { Effect } from 'effect'
import { executeCreate, executeUpdate } from '../command-handler.js'
import { handleError } from '../http/error-handler.js'
import { etagHeader, requireIfMatchHeader } from '../http/version.js'
import { commandResultResponse, jsonResponse } from './common.js'

export const ordersCommandsGroupLive = HttpApiBuilder.group(CqrsApi, 'ordersCommands', (handlers) =>
  handlers
    .handle('createOrder', ({ payload }) =>
      Effect.gen(function* () {
        const orderId = yield* generateId
        const streamId = forOrder(orderId)
        const command = new OrderCommands.CreateOrder({
          orderId,
          customerId: payload.customerId,
          orderNumber: payload.orderNumber,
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
    .handle('addOrderLine', ({ payload, path, headers }) =>
      Effect.gen(function* () {
        const ifMatchVersion = yield* requireIfMatchHeader(headers['if-match'])
        const lineId = yield* generateId
        const streamId = forOrder(path.id)
        const command = new OrderCommands.AddLine({
          lineId,
          productId: payload.productId,
          productName: payload.productName,
          quantity: payload.quantity,
          unitPrice: payload.unitPrice,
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
    .handle('confirmOrder', ({ path, headers }) =>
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
    .handle('shipOrder', ({ payload, path, headers }) =>
      Effect.gen(function* () {
        const ifMatchVersion = yield* requireIfMatchHeader(headers['if-match'])
        const streamId = forOrder(path.id)
        const command = new OrderCommands.Ship({ trackingNumber: payload.trackingNumber })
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
    .handle('cancelOrder', ({ payload, path, headers }) =>
      Effect.gen(function* () {
        const ifMatchVersion = yield* requireIfMatchHeader(headers['if-match'])
        const streamId = forOrder(path.id)
        const command = new OrderCommands.Cancel({ reason: payload.reason })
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
    .handle('getOrder', ({ path }) =>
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
    .handle('listOrders', ({ urlParams }) =>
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
