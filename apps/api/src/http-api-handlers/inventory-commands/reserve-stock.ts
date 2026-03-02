import { CqrsApi } from '@cqrs-micro/contracts'
import { forInventory, Inventory, InventoryCommands, type InventoryEvents } from '@cqrs-micro/core'
import { HttpApiBuilder } from '@effect/platform'
import { Effect } from 'effect'
import { executeUpdate } from '../../command-handler.js'
import { handleError } from '../../http/error-handler.js'
import { requireIfMatchHeader } from '../../http/version.js'
import { commandResultResponse } from '../common.js'

const inventoryDecide = Inventory.decide as (
  command: InventoryCommands.InventoryCommand,
  state: Inventory.InventoryState,
) => Effect.Effect<readonly InventoryEvents.InventoryEvent[], any>

export const reserveStockHandler = HttpApiBuilder.handler(
  CqrsApi,
  'inventoryCommands',
  'reserveStock',
  ({ payload, headers }: any) : any =>
    Effect.gen(function* () : any {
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
