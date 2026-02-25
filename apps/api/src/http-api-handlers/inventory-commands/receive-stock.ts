import { CqrsApi } from '@cqrs-micro/contracts'
import { forInventory, Inventory, InventoryCommands, type InventoryEvents, wrapEvents } from '@cqrs-micro/core'
import { EventStore } from '@cqrs-micro/db'
import { HttpApiBuilder } from '@effect/platform'
import { Effect } from 'effect'
import { loadOrInit } from '../../command-handler.js'
import { handleError } from '../../http/error-handler.js'
import { InvalidIfMatchError, PreconditionFailedError, parseIfMatch } from '../../http/version.js'
import { commandResultResponse } from '../common.js'

const inventoryDecide = Inventory.decide as (
  command: InventoryCommands.InventoryCommand,
  state: Inventory.InventoryState,
) => Effect.Effect<readonly InventoryEvents.InventoryEvent[], any>

export const receiveStockHandler = HttpApiBuilder.handler(
  CqrsApi,
  'inventoryCommands',
  'receiveStock',
  ({ payload, headers }) =>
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
