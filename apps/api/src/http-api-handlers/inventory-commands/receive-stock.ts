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
  ({ payload, headers }: any) : any =>
    Effect.gen(function* () : any {
      // イベントの履歴をつかって、集約インスタンスの現在の状態を再現する
      const streamId = forInventory(payload.warehouseId, payload.productId)
      const { state, version: currentVersion } = yield* loadOrInit(streamId, Inventory.initialState, Inventory.evolve)

      // クライアントが意図した通りのバージョニングかを確認する（アプリケーションでの楽観的ロック）
      const ifMatchHeader = headers['if-match']
      const ifMatchVersion = parseIfMatch(ifMatchHeader)
      if (ifMatchHeader !== undefined && ifMatchVersion === undefined) {
        return yield* Effect.fail(new InvalidIfMatchError())
      }

      if (ifMatchVersion !== undefined && ifMatchVersion !== currentVersion) {
        return yield* Effect.fail(new PreconditionFailedError({ expected: ifMatchVersion, actual: currentVersion }))
      }

      // コマンドの実行
      const command = new InventoryCommands.ReceiveStock({
        warehouseId: payload.warehouseId,
        productId: payload.productId,
        quantity: payload.quantity,
        reference: payload.reference,
      })

      const events = yield* inventoryDecide(command, state)

      // イベントの記録
      const wrapped = yield* wrapEvents(streamId, events)
      const store = yield* EventStore
      const { newVersion } = yield* store.appendToStream(streamId, wrapped, currentVersion)

      // レスポンスの生成
      return commandResultResponse({ streamId, version: newVersion })
    }).pipe(Effect.catchAll(handleError)),
)
