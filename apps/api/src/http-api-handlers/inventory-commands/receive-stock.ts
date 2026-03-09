import { CqrsApi } from '@cqrs-micro/contracts'
import { forInventory, Inventory, InventoryCommands } from '@cqrs-micro/core'
import { HttpApiBuilder } from '@effect/platform'
import { Effect } from 'effect'
import { executeUpsert } from '../../command-handler.js'
import { handleError } from '../../http/error-handler.js'
import { parseIfMatchHeader } from '../../http/version.js'
import { commandResultResponse } from '../common.js'

export const receiveStockHandler = HttpApiBuilder.handler(
  CqrsApi,
  'inventoryCommands',
  'receiveStock',
  ({ payload, headers }) =>
    Effect.gen(function* () {
      const ifMatchHeader = headers['if-match']
      const ifMatchVersion = ifMatchHeader === undefined ? 0 : yield* parseIfMatchHeader(ifMatchHeader)

      const streamId = forInventory(payload.warehouseId, payload.productId)

      const command = new InventoryCommands.ReceiveStock({
        warehouseId: payload.warehouseId,
        productId: payload.productId,
        quantity: payload.quantity,
        reference: payload.reference,
      })

      const result = yield* executeUpsert({
        streamId,
        ifMatchVersion,
        command,
        initialState: Inventory.initialState,
        evolve: Inventory.evolve,
        decide: Inventory.decideReceiveStock,
      })

      return yield* commandResultResponse({ streamId: result.streamId, version: result.version })
    }).pipe(Effect.catchAll(handleError)),
)
