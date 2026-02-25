import { CqrsApi } from '@cqrs-micro/contracts'
import { forInventory, Inventory, InventoryCommands, type InventoryEvents, wrapEvents } from '@cqrs-micro/core'
import { EventStore } from '@cqrs-micro/db'
import { HttpApiBuilder } from '@effect/platform'
import * as Headers from '@effect/platform/Headers'
import * as SqlClient from '@effect/sql/SqlClient'
import { Effect } from 'effect'
import { executeUpdate, loadOrInit } from '../command-handler.js'
import { handleError } from '../http/error-handler.js'
import {
  etagHeader,
  InvalidIfMatchError,
  PreconditionFailedError,
  parseIfMatch,
  requireIfMatchHeader,
} from '../http/version.js'
import { commandResultResponse, jsonResponse } from './common.js'

const inventoryDecide = Inventory.decide as (
  command: InventoryCommands.InventoryCommand,
  state: Inventory.InventoryState,
) => Effect.Effect<readonly InventoryEvents.InventoryEvent[], any>

export const inventoryCommandsGroupLive = HttpApiBuilder.group(CqrsApi, 'inventoryCommands', (handlers) =>
  handlers
    .handle('receiveStock', ({ payload, headers }) =>
      Effect.gen(function* () {
        const streamId = forInventory(payload.warehouseId, payload.productId)
        const command = new InventoryCommands.ReceiveStock({
          warehouseId: payload.warehouseId,
          productId: payload.productId,
          quantity: payload.quantity,
          reference: payload.reference,
        })

        const { state, version: currentVersion } = yield* loadOrInit(streamId, Inventory.initialState, Inventory.evolve)

        const ifMatchHeader = headers['if-match']
        const ifMatchVersion = parseIfMatch(ifMatchHeader)
        if (ifMatchHeader !== undefined && ifMatchVersion === undefined) {
          return yield* Effect.fail(new InvalidIfMatchError())
        }

        if (ifMatchVersion !== undefined && ifMatchVersion !== currentVersion) {
          return yield* Effect.fail(new PreconditionFailedError({ expected: ifMatchVersion, actual: currentVersion }))
        }

        const events = yield* inventoryDecide(command, state)
        const wrapped = yield* wrapEvents(streamId, events)
        const store = yield* EventStore
        const { newVersion } = yield* store.appendToStream(streamId, wrapped, currentVersion)

        return commandResultResponse({ streamId, version: newVersion })
      }).pipe(Effect.catchAll(handleError)),
    )
    .handle('reserveStock', ({ payload, headers }) =>
      Effect.gen(function* () {
        const ifMatchVersion = yield* requireIfMatchHeader(headers['if-match'])
        const streamId = forInventory(payload.warehouseId, payload.productId)
        const command = new InventoryCommands.Reserve({
          orderId: payload.orderId,
          quantity: payload.quantity,
        })
        const result = yield* executeUpdate({
          streamId,
          ifMatchVersion,
          command,
          initialState: Inventory.initialState,
          evolve: Inventory.evolve,
          decide: inventoryDecide,
        })
        return commandResultResponse(result)
      }).pipe(Effect.catchAll(handleError)),
    )
    .handle('releaseStock', ({ payload, headers }) =>
      Effect.gen(function* () {
        const ifMatchVersion = yield* requireIfMatchHeader(headers['if-match'])
        const streamId = forInventory(payload.warehouseId, payload.productId)
        const command = new InventoryCommands.Release({
          orderId: payload.orderId,
          quantity: payload.quantity,
          reason: payload.reason,
        })
        const result = yield* executeUpdate({
          streamId,
          ifMatchVersion,
          command,
          initialState: Inventory.initialState,
          evolve: Inventory.evolve,
          decide: inventoryDecide,
        })
        return commandResultResponse(result)
      }).pipe(Effect.catchAll(handleError)),
    )
    .handle('shipStock', ({ payload, headers }) =>
      Effect.gen(function* () {
        const ifMatchVersion = yield* requireIfMatchHeader(headers['if-match'])
        const streamId = forInventory(payload.warehouseId, payload.productId)
        const command = new InventoryCommands.ShipStock({
          orderId: payload.orderId,
          quantity: payload.quantity,
        })
        const result = yield* executeUpdate({
          streamId,
          ifMatchVersion,
          command,
          initialState: Inventory.initialState,
          evolve: Inventory.evolve,
          decide: inventoryDecide,
        })
        return commandResultResponse(result)
      }).pipe(Effect.catchAll(handleError)),
    ),
)

export const inventoryQueriesGroupLive = HttpApiBuilder.group(CqrsApi, 'inventoryQueries', (handlers) =>
  handlers
    .handle('listAvailability', ({ urlParams }) =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient
        const warehouseId = urlParams.warehouseId
        const productId = urlParams.productId

        if (warehouseId && productId) {
          const items = yield* sql`
            SELECT * FROM inventory_items
            WHERE warehouse_id = ${warehouseId} AND product_id = ${productId}
          `
          if (items.length === 0) {
            return jsonResponse({ error: 'Not Found' }, 404)
          }
          const item = items[0]
          const version = item.version as number
          return jsonResponse(item, 200, Headers.fromInput({ etag: etagHeader(version) }))
        }

        const items = warehouseId
          ? yield* sql`SELECT * FROM inventory_items WHERE warehouse_id = ${warehouseId} ORDER BY product_id`
          : productId
            ? yield* sql`SELECT * FROM inventory_items WHERE product_id = ${productId} ORDER BY warehouse_id`
            : yield* sql`SELECT * FROM inventory_items ORDER BY warehouse_id, product_id`

        return jsonResponse({ items, total: items.length }, 200)
      }).pipe(Effect.catchAll(handleError)),
    )
    .handle('listInventoryLedger', ({ urlParams }) =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient
        const warehouseId = urlParams.warehouseId
        const productId = urlParams.productId
        const limit = urlParams.limit ?? 20
        const offset = urlParams.offset ?? 0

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
        return jsonResponse({ items, total }, 200)
      }).pipe(Effect.catchAll(handleError)),
    ),
)
