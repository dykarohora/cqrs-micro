import { CqrsApi } from '@cqrs-micro/contracts'
import { forInventory, Inventory, InventoryCommands, wrapEvents } from '@cqrs-micro/core'
import { AggregateRepository } from '@cqrs-micro/db'
import { HttpApiBuilder } from '@effect/platform'
import { Effect } from 'effect'
import { ensureExpectedVersion, loadOrInit } from '../../command-handler.js'
import { handleError } from '../../http/error-handler.js'
import { parseIfMatchHeader } from '../../http/version.js'
import { commandResultResponse } from '../common.js'

export const receiveStockHandler = HttpApiBuilder.handler(
  CqrsApi,
  'inventoryCommands',
  'receiveStock',
  ({ payload, headers }) =>
    Effect.gen(function* () {
      // イベントの履歴をつかって、集約インスタンスの現在の状態を再現する
      const streamId = forInventory(payload.warehouseId, payload.productId)
      const { state, version: currentVersion } = yield* loadOrInit(streamId, Inventory.initialState, Inventory.evolve)

      // クライアントが意図した通りのバージョニングかを確認する（アプリケーションでの楽観的ロック）
      const ifMatchHeader = headers['if-match']
      const expectedVersion = ifMatchHeader === undefined ? 0 : yield* parseIfMatchHeader(ifMatchHeader)
      yield* ensureExpectedVersion(expectedVersion, currentVersion)

      // コマンドを実行してイベントを生成する
      const command = new InventoryCommands.ReceiveStock({
        warehouseId: payload.warehouseId,
        productId: payload.productId,
        quantity: payload.quantity,
        reference: payload.reference,
      })

      const events = yield* Inventory.decide(command, state)

      // イベントの記録
      const repo = yield* AggregateRepository
      const wrapped = yield* wrapEvents(streamId, events)
      const { newVersion } = yield* repo.save(streamId, wrapped, currentVersion)

      // レスポンスの生成
      return commandResultResponse({ streamId, version: newVersion })
    }).pipe(Effect.catchAll(handleError)),
)
