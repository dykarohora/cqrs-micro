import { CqrsApi } from '@cqrs-micro/contracts'
import { forInventory, Inventory, InventoryCommands, InventoryErrors, type InventoryEvents } from '@cqrs-micro/core'
import { HttpApiBuilder } from '@effect/platform'
import { Effect } from 'effect'
import { executeUpdate } from '../../command-handler.js'
import { handleError } from '../../http/error-handler.js'
import { requireIfMatchHeader } from '../../http/version.js'
import { commandResultResponse } from '../common.js'

const decideShip = (
  command: InventoryCommands.ShipStock,
  state: Inventory.InventoryState,
): Effect.Effect<readonly InventoryEvents.InventoryEvent[], InventoryErrors.ShipExceedsReservedError> =>
  Inventory.decide(command, state)

export const shipStockHandler = HttpApiBuilder.handler(
  CqrsApi,
  'inventoryCommands',
  'shipStock',
  ({ payload, headers }) =>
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
        decide: decideShip,
      })
      return commandResultResponse(result)
    }).pipe(Effect.catchAll(handleError)),
)
