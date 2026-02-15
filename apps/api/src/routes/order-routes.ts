import { Effect, Option } from 'effect'
import * as HttpRouter from '@effect/platform/HttpRouter'
import * as HttpServerRequest from '@effect/platform/HttpServerRequest'
import * as HttpServerResponse from '@effect/platform/HttpServerResponse'
import * as Headers from '@effect/platform/Headers'
import * as SqlClient from '@effect/sql/SqlClient'
import { Schema } from 'effect'
import {
  Order,
  OrderCommands,
  forOrder,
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

const CreateOrderBody = Schema.Struct({
  customerId: Schema.String,
  orderNumber: Schema.String,
})

const AddLineBody = Schema.Struct({
  productId: Schema.String,
  productName: Schema.String,
  quantity: Schema.Number.pipe(Schema.int(), Schema.greaterThan(0)),
  unitPrice: Schema.Number.pipe(Schema.greaterThanOrEqualTo(0)),
})

const ShipBody = Schema.Struct({
  trackingNumber: Schema.String,
})

const CancelBody = Schema.Struct({
  reason: Schema.String,
})

export const orderRoutes = HttpRouter.empty.pipe(
  // POST /  → CreateOrder
  HttpRouter.post(
    '/',
    Effect.gen(function* () {
      const req = yield* HttpServerRequest.HttpServerRequest
      const body = yield* Effect.flatMap(req.json, Schema.decodeUnknown(CreateOrderBody))
      const orderId = yield* generateId
      const streamId = forOrder(orderId)
      const command = new OrderCommands.CreateOrder({ orderId, customerId: body.customerId, orderNumber: body.orderNumber })
      const result = yield* executeCreate({
        streamId,
        command,
        initialState: Order.initialState,
        decide: Order.decide,
      })
      return yield* commandResult(result)
    }).pipe(Effect.catchAll(handleError)),
  ),

  // POST /:id/lines → AddLine
  HttpRouter.post(
    '/:id/lines',
    Effect.gen(function* () {
      const req = yield* HttpServerRequest.HttpServerRequest
      const { id } = yield* HttpRouter.params
      const ifMatchVersion = yield* requireIfMatch(req)
      const body = yield* Effect.flatMap(req.json, Schema.decodeUnknown(AddLineBody))
      const lineId = yield* generateId
      const streamId = forOrder(id!)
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
      return yield* commandResult(result)
    }).pipe(Effect.catchAll(handleError)),
  ),

  // POST /:id/confirm → Confirm
  HttpRouter.post(
    '/:id/confirm',
    Effect.gen(function* () {
      const req = yield* HttpServerRequest.HttpServerRequest
      const { id } = yield* HttpRouter.params
      const ifMatchVersion = yield* requireIfMatch(req)
      const streamId = forOrder(id!)
      const command = new OrderCommands.Confirm({})
      const result = yield* executeUpdate({
        streamId,
        ifMatchVersion,
        command,
        initialState: Order.initialState,
        evolve: Order.evolve,
        decide: Order.decide,
      })
      return yield* commandResult(result)
    }).pipe(Effect.catchAll(handleError)),
  ),

  // POST /:id/ship → Ship
  HttpRouter.post(
    '/:id/ship',
    Effect.gen(function* () {
      const req = yield* HttpServerRequest.HttpServerRequest
      const { id } = yield* HttpRouter.params
      const ifMatchVersion = yield* requireIfMatch(req)
      const body = yield* Effect.flatMap(req.json, Schema.decodeUnknown(ShipBody))
      const streamId = forOrder(id!)
      const command = new OrderCommands.Ship({ trackingNumber: body.trackingNumber })
      const result = yield* executeUpdate({
        streamId,
        ifMatchVersion,
        command,
        initialState: Order.initialState,
        evolve: Order.evolve,
        decide: Order.decide,
      })
      return yield* commandResult(result)
    }).pipe(Effect.catchAll(handleError)),
  ),

  // POST /:id/cancel → Cancel
  HttpRouter.post(
    '/:id/cancel',
    Effect.gen(function* () {
      const req = yield* HttpServerRequest.HttpServerRequest
      const { id } = yield* HttpRouter.params
      const ifMatchVersion = yield* requireIfMatch(req)
      const body = yield* Effect.flatMap(req.json, Schema.decodeUnknown(CancelBody))
      const streamId = forOrder(id!)
      const command = new OrderCommands.Cancel({ reason: body.reason })
      const result = yield* executeUpdate({
        streamId,
        ifMatchVersion,
        command,
        initialState: Order.initialState,
        evolve: Order.evolve,
        decide: Order.decide,
      })
      return yield* commandResult(result)
    }).pipe(Effect.catchAll(handleError)),
  ),

  // GET /:id → Order detail
  HttpRouter.get(
    '/:id',
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient
      const { id } = yield* HttpRouter.params
      const orders = yield* sql`SELECT * FROM orders WHERE id = ${id!}`
      if (orders.length === 0) {
        return yield* HttpServerResponse.json({ error: 'Not Found' }, { status: 404 })
      }
      const order = orders[0]
      const lines = yield* sql`SELECT * FROM order_lines WHERE order_id = ${id!} ORDER BY id`
      const version = order.version as number
      return yield* HttpServerResponse.json(
        { ...order, lines },
        { status: 200, headers: Headers.fromInput({ etag: etagHeader(version) }) },
      )
    }).pipe(Effect.catchAll(handleError)),
  ),

  // GET / → Order list
  HttpRouter.get(
    '/',
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient
      const searchParams = yield* HttpServerRequest.ParsedSearchParams
      const status = searchParams.status as string | undefined
      const limit = Number(searchParams.limit) || 20
      const offset = Number(searchParams.offset) || 0

      const items = status
        ? yield* sql`SELECT * FROM orders WHERE status = ${status} ORDER BY created_at DESC LIMIT ${limit} OFFSET ${offset}`
        : yield* sql`SELECT * FROM orders ORDER BY created_at DESC LIMIT ${limit} OFFSET ${offset}`

      const countResult = status
        ? yield* sql`SELECT count(*)::int as total FROM orders WHERE status = ${status}`
        : yield* sql`SELECT count(*)::int as total FROM orders`

      const total = countResult[0]?.total ?? 0
      return yield* HttpServerResponse.json({ items, total }, { status: 200 })
    }).pipe(Effect.catchAll(handleError)),
  ),
)
