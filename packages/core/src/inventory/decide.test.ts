import { Effect } from 'effect'
import { describe, expect, it } from 'vitest'
import { fold } from '../shared/decider.js'
import { StockReceived, StockReserved } from './events.js'
import { ReceiveStock, Release, Reserve, ShipStock } from './commands.js'
import { available, decide, evolve, initialState } from './inventory.js'

const stateWithStock = (quantity: number) =>
  fold(initialState, evolve, [
    new StockReceived({ warehouseId: 'wh-01', productId: 'prod-01', quantity, reference: 'PO-001' }),
  ])

const stateWithReservation = (onHand: number, reserved: number) =>
  fold(initialState, evolve, [
    new StockReceived({ warehouseId: 'wh-01', productId: 'prod-01', quantity: onHand, reference: 'PO-001' }),
    new StockReserved({ orderId: 'order-01', quantity: reserved }),
  ])

describe('Inventory decide', () => {
  describe('ReceiveStock', () => {
    it('入庫コマンドで StockReceived イベントが生成される', () => {
      const events = Effect.runSync(
        decide(
          new ReceiveStock({ warehouseId: 'wh-01', productId: 'prod-01', quantity: 100, reference: 'PO-001' }),
          initialState,
        ),
      )
      expect(events).toHaveLength(1)
      expect(events[0]._tag).toBe('StockReceived')
    })
  })

  describe('Reserve', () => {
    it('在庫が足りていれば StockReserved イベントが生成される', () => {
      const state = stateWithStock(100)
      const events = Effect.runSync(decide(new Reserve({ orderId: 'order-01', quantity: 30 }), state))
      expect(events).toHaveLength(1)
      expect(events[0]._tag).toBe('StockReserved')
    })

    it('在庫が足りなければ InsufficientStockError で失敗する', () => {
      const state = stateWithStock(5)
      const result = Effect.runSyncExit(decide(new Reserve({ orderId: 'order-01', quantity: 10 }), state))
      expect(result._tag).toBe('Failure')
    })

    it('引当可能数を超える引当は失敗する', () => {
      const state = stateWithReservation(100, 90)
      expect(available(state)).toBe(10)
      const result = Effect.runSyncExit(decide(new Reserve({ orderId: 'order-02', quantity: 20 }), state))
      expect(result._tag).toBe('Failure')
    })
  })

  describe('Release', () => {
    it('予約済み分を解放できる', () => {
      const state = stateWithReservation(100, 30)
      const events = Effect.runSync(
        decide(new Release({ orderId: 'order-01', quantity: 30, reason: 'キャンセル' }), state),
      )
      expect(events).toHaveLength(1)
      expect(events[0]._tag).toBe('StockReleased')
    })

    it('予約数を超える解放は失敗する', () => {
      const state = stateWithReservation(100, 10)
      const result = Effect.runSyncExit(
        decide(new Release({ orderId: 'order-01', quantity: 20, reason: '補正' }), state),
      )
      expect(result._tag).toBe('Failure')
    })
  })

  describe('ShipStock', () => {
    it('予約済み分を出荷できる', () => {
      const state = stateWithReservation(100, 30)
      const events = Effect.runSync(decide(new ShipStock({ orderId: 'order-01', quantity: 30 }), state))
      expect(events).toHaveLength(1)
      expect(events[0]._tag).toBe('StockShipped')
    })

    it('予約数を超える出荷は失敗する', () => {
      const state = stateWithReservation(100, 10)
      const result = Effect.runSyncExit(decide(new ShipStock({ orderId: 'order-01', quantity: 20 }), state))
      expect(result._tag).toBe('Failure')
    })
  })
})
