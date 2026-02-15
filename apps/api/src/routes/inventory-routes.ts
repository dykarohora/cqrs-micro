import { Effect, Option, Schema } from 'effect'
import * as HttpRouter from '@effect/platform/HttpRouter'
import * as HttpServerRequest from '@effect/platform/HttpServerRequest'
import * as HttpServerResponse from '@effect/platform/HttpServerResponse'
import * as Headers from '@effect/platform/Headers'
import * as SqlClient from '@effect/sql/SqlClient'
import {
  Inventory,
  InventoryCommands,
  InventoryEvents,
  forInventory,
} from '@cqrs-micro/core'
import { EventStore } from '@cqrs-micro/db'
import { executeUpdate, loadOrInit } from '../command-handler.js'
import {
  parseIfMatch,
  etagHeader,
  requireIfMatchHeader,
  InvalidIfMatchError,
  PreconditionFailedError,
} from '../http/version.js'
import { handleError } from '../http/error-handler.js'
import { wrapEvents } from '@cqrs-micro/core'

// Inventory.decide はオーバーロードで定義されているため、union 型のコマンドを受け付けるよう型を合わせる
const inventoryDecide = Inventory.decide as (
  command: InventoryCommands.InventoryCommand,
  state: Inventory.InventoryState,
) => Effect.Effect<readonly InventoryEvents.InventoryEvent[], any>

const requireIfMatch = (req: HttpServerRequest.HttpServerRequest) => {
  const header = Option.getOrUndefined(Headers.get(req.headers, 'if-match'))
  return requireIfMatchHeader(header)
}

const commandResult = (result: { streamId: string; version: number }) =>
  HttpServerResponse.json(
    { streamId: result.streamId, version: result.version },
    { status: 201, headers: Headers.fromInput({ etag: etagHeader(result.version) }) },
  )

const ReceiveStockBody = Schema.Struct({
  warehouseId: Schema.String,
  productId: Schema.String,
  quantity: Schema.Number.pipe(Schema.int(), Schema.greaterThan(0)),
  reference: Schema.String,
})

const ReserveBody = Schema.Struct({
  warehouseId: Schema.String,
  productId: Schema.String,
  orderId: Schema.String,
  quantity: Schema.Number.pipe(Schema.int(), Schema.greaterThan(0)),
})

const ReleaseBody = Schema.Struct({
  warehouseId: Schema.String,
  productId: Schema.String,
  orderId: Schema.String,
  quantity: Schema.Number.pipe(Schema.int(), Schema.greaterThan(0)),
  reason: Schema.String,
})

const ShipStockBody = Schema.Struct({
  warehouseId: Schema.String,
  productId: Schema.String,
  orderId: Schema.String,
  quantity: Schema.Number.pipe(Schema.int(), Schema.greaterThan(0)),
})

export const inventoryRoutes = HttpRouter.empty.pipe(
  // POST /receive → ReceiveStock (loadOrInit: create if not exists, update otherwise)
  HttpRouter.post(
    '/receive',
    Effect.gen(function* () {
      const req = yield* HttpServerRequest.HttpServerRequest
      const body = yield* Effect.flatMap(req.json, Schema.decodeUnknown(ReceiveStockBody))
      const streamId = forInventory(body.warehouseId, body.productId)
      const command = new InventoryCommands.ReceiveStock({
        warehouseId: body.warehouseId,
        productId: body.productId,
        quantity: body.quantity,
        reference: body.reference,
      })

      // loadOrInit: 存在しなければ初期状態(version=0)、存在すれば既存状態
      const { state, version: currentVersion } = yield* loadOrInit(
        streamId,
        Inventory.initialState,
        Inventory.evolve,
      )

      // If-Match は任意: 存在しない場合は新規作成として扱う
      const ifMatchHeader = Option.getOrUndefined(Headers.get(req.headers, 'if-match'))
      const ifMatchVersion = parseIfMatch(ifMatchHeader)
      if (ifMatchHeader !== undefined && ifMatchVersion === undefined) {
        return yield* Effect.fail(new InvalidIfMatchError())
      }

      if (ifMatchVersion !== undefined && ifMatchVersion !== currentVersion) {
        return yield* Effect.fail(
          new PreconditionFailedError({ expected: ifMatchVersion, actual: currentVersion }),
        )
      }

      const events = yield* inventoryDecide(command, state)
      const wrapped = yield* wrapEvents(streamId, events)
      const store = yield* EventStore
      const { newVersion } = yield* store.appendToStream(streamId, wrapped, currentVersion)
      return yield* commandResult({ streamId, version: newVersion })
    }).pipe(Effect.catchAll(handleError)),
  ),

  // POST /reserve → Reserve
  HttpRouter.post(
    '/reserve',
    Effect.gen(function* () {
      const req = yield* HttpServerRequest.HttpServerRequest
      const body = yield* Effect.flatMap(req.json, Schema.decodeUnknown(ReserveBody))
      const streamId = forInventory(body.warehouseId, body.productId)
      const ifMatchVersion = yield* requireIfMatch(req)
      const command = new InventoryCommands.Reserve({
        orderId: body.orderId,
        quantity: body.quantity,
      })
      const result = yield* executeUpdate({
        streamId,
        ifMatchVersion,
        command,
        initialState: Inventory.initialState,
        evolve: Inventory.evolve,
        decide: inventoryDecide,
      })
      return yield* commandResult(result)
    }).pipe(Effect.catchAll(handleError)),
  ),

  // POST /release → Release
  HttpRouter.post(
    '/release',
    Effect.gen(function* () {
      const req = yield* HttpServerRequest.HttpServerRequest
      const body = yield* Effect.flatMap(req.json, Schema.decodeUnknown(ReleaseBody))
      const streamId = forInventory(body.warehouseId, body.productId)
      const ifMatchVersion = yield* requireIfMatch(req)
      const command = new InventoryCommands.Release({
        orderId: body.orderId,
        quantity: body.quantity,
        reason: body.reason,
      })
      const result = yield* executeUpdate({
        streamId,
        ifMatchVersion,
        command,
        initialState: Inventory.initialState,
        evolve: Inventory.evolve,
        decide: inventoryDecide,
      })
      return yield* commandResult(result)
    }).pipe(Effect.catchAll(handleError)),
  ),

  // POST /ship → ShipStock
  HttpRouter.post(
    '/ship',
    Effect.gen(function* () {
      const req = yield* HttpServerRequest.HttpServerRequest
      const body = yield* Effect.flatMap(req.json, Schema.decodeUnknown(ShipStockBody))
      const streamId = forInventory(body.warehouseId, body.productId)
      const ifMatchVersion = yield* requireIfMatch(req)
      const command = new InventoryCommands.ShipStock({
        orderId: body.orderId,
        quantity: body.quantity,
      })
      const result = yield* executeUpdate({
        streamId,
        ifMatchVersion,
        command,
        initialState: Inventory.initialState,
        evolve: Inventory.evolve,
        decide: inventoryDecide,
      })
      return yield* commandResult(result)
    }).pipe(Effect.catchAll(handleError)),
  ),

  // GET /availability → inventory_items
  HttpRouter.get(
    '/availability',
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient
      const searchParams = yield* HttpServerRequest.ParsedSearchParams
      const warehouseId = searchParams.warehouseId as string | undefined
      const productId = searchParams.productId as string | undefined

      if (warehouseId && productId) {
        const items = yield* sql`
          SELECT * FROM inventory_items
          WHERE warehouse_id = ${warehouseId} AND product_id = ${productId}
        `
        if (items.length === 0) {
          return yield* HttpServerResponse.json({ error: 'Not Found' }, { status: 404 })
        }
        const item = items[0]
        const version = item.version as number
        return yield* HttpServerResponse.json(
          item,
          { status: 200, headers: Headers.fromInput({ etag: etagHeader(version) }) },
        )
      }

      const items = warehouseId
        ? yield* sql`SELECT * FROM inventory_items WHERE warehouse_id = ${warehouseId} ORDER BY product_id`
        : productId
          ? yield* sql`SELECT * FROM inventory_items WHERE product_id = ${productId} ORDER BY warehouse_id`
          : yield* sql`SELECT * FROM inventory_items ORDER BY warehouse_id, product_id`

      return yield* HttpServerResponse.json({ items, total: items.length }, { status: 200 })
    }).pipe(Effect.catchAll(handleError)),
  ),

  // GET /ledger → inventory_ledger
  HttpRouter.get(
    '/ledger',
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient
      const searchParams = yield* HttpServerRequest.ParsedSearchParams
      const warehouseId = searchParams.warehouseId as string | undefined
      const productId = searchParams.productId as string | undefined
      const limit = Number(searchParams.limit) || 20
      const offset = Number(searchParams.offset) || 0

      const items =
        warehouseId && productId
          ? yield* sql`
              SELECT * FROM inventory_ledger
              WHERE warehouse_id = ${warehouseId} AND product_id = ${productId}
              ORDER BY occurred_at DESC LIMIT ${limit} OFFSET ${offset}
            `
          : warehouseId
            ? yield* sql`
                SELECT * FROM inventory_ledger
                WHERE warehouse_id = ${warehouseId}
                ORDER BY occurred_at DESC LIMIT ${limit} OFFSET ${offset}
              `
            : yield* sql`
                SELECT * FROM inventory_ledger
                ORDER BY occurred_at DESC LIMIT ${limit} OFFSET ${offset}
              `

      const countResult =
        warehouseId && productId
          ? yield* sql`SELECT count(*)::int as total FROM inventory_ledger WHERE warehouse_id = ${warehouseId} AND product_id = ${productId}`
          : warehouseId
            ? yield* sql`SELECT count(*)::int as total FROM inventory_ledger WHERE warehouse_id = ${warehouseId}`
            : yield* sql`SELECT count(*)::int as total FROM inventory_ledger`

      const total = countResult[0]?.total ?? 0
      return yield* HttpServerResponse.json({ items, total }, { status: 200 })
    }).pipe(Effect.catchAll(handleError)),
  ),
)
