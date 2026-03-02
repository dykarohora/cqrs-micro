import { Effect } from 'effect'
import { describe, expect, it } from 'vitest'
import { fold } from '../shared/decider.js'
import { ReceiveStock, Release, Reserve, ShipStock } from './commands.js'
import { StockReceived, StockReserved } from './events.js'
import { decide, evolve, initialState, type InventoryState } from './inventory.js'

const warehouseId = 'wh-01'
const productId = 'prod-01'
const orderId = 'order-01'
const reference = 'PO-001'
const releaseReason = 'キャンセル'

const stateWithReservation = (onHand: number, reserved: number): InventoryState =>
  fold(initialState, evolve, [
    new StockReceived({ warehouseId, productId, quantity: onHand, reference }),
    new StockReserved({ orderId, quantity: reserved }),
  ])

describe('Inventory decide', () : any => {
  describe('ReceiveStock', () : any => {
    it.each([1, 100])('入庫 quantity=%i で StockReceived イベントが生成される', (quantity: any) : any => {
      const events = Effect.runSync(
        decide(new ReceiveStock({ warehouseId, productId, quantity, reference }), initialState),
      )
      expect(events).toHaveLength(1)
      expect(events[0]._tag).toBe('StockReceived')
      if (events[0]._tag !== 'StockReceived') {
        throw new Error('test failed')
      }

      expect(events[0].quantity).toBe(quantity)
      expect(events[0].warehouseId).toBe(warehouseId)
      expect(events[0].productId).toBe(productId)
      expect(events[0].reference).toBe(reference)
    })
  })

  describe('Reserve', () : any => {
    it.each([
      { onHand: 10, reserved: 0, request: 1 },
      { onHand: 10, reserved: 0, request: 10 },
      { onHand: 10, reserved: 9, request: 1 },
    ])('在庫が足りていれば StockReserved イベントが生成される (onHand=$onHand reserved=$reserved request=$request)', ({
      onHand,
      reserved,
      request,
    }: any) : any => {
      const state = stateWithReservation(onHand, reserved)
      const events = Effect.runSync(decide(new Reserve({ orderId, quantity: request }), state))
      expect(events).toHaveLength(1)
      expect(events[0]._tag).toBe('StockReserved')
      if (events[0]._tag !== 'StockReserved') {
        throw new Error('test failed')
      }
      expect(events[0].orderId).toBe(orderId)
      expect(events[0].quantity).toBe(request)
    })

    it.each([
      { onHand: 5, reserved: 0, request: 10, availableQuantity: 5 },
      { onHand: 10, reserved: 9, request: 2, availableQuantity: 1 },
    ])('在庫不足なら InsufficientStockError (onHand=$onHand reserved=$reserved request=$request)', ({
      onHand,
      reserved,
      request,
      availableQuantity,
    }: any) : any => {
      expect.assertions(2)
      const state = stateWithReservation(onHand, reserved)
      Effect.runSync(
        decide(new Reserve({ orderId, quantity: request }), state).pipe(
          Effect.catchTag('InsufficientStockError', (error: any): Effect.Effect<void, never, never> =>
            Effect.sync((): void => {
              expect(error.available).toBe(availableQuantity)
              expect(error.requested).toBe(request)
            }),
          ),
        ),
      )
    })

    it('引当可能数を超える引当は失敗する', () : any => {
      expect.assertions(2)
      const state = stateWithReservation(100, 90)
      Effect.runSync(
        decide(new Reserve({ orderId: 'order-02', quantity: 20 }), state).pipe(
          Effect.catchTag('InsufficientStockError', (error: any): Effect.Effect<void, never, never> =>
            Effect.sync((): void => {
              expect(error.available).toBe(10)
              expect(error.requested).toBe(20)
            }),
          ),
        ),
      )
    })
  })

  describe('Release', () : any => {
    it.each([
      { reserved: 10, request: 1 },
      { reserved: 10, request: 10 },
    ])('予約済み分を解放できる (reserved=$reserved request=$request)', ({ reserved, request }: any) : any => {
      const state = stateWithReservation(100, reserved)
      const events = Effect.runSync(decide(new Release({ orderId, quantity: request, reason: releaseReason }), state))
      expect(events).toHaveLength(1)
      expect(events[0]._tag).toBe('StockReleased')
      if (events[0]._tag !== 'StockReleased') {
        throw new Error('test failed')
      }
      expect(events[0].orderId).toBe(orderId)
      expect(events[0].quantity).toBe(request)
      expect(events[0].reason).toBe(releaseReason)
    })

    it.each([
      { reserved: 0, request: 1 },
      { reserved: 10, request: 11 },
    ])('予約数超過の解放は失敗する (reserved=$reserved request=$request)', ({ reserved, request }: any) : any => {
      expect.assertions(2)
      const state = stateWithReservation(100, reserved)
      Effect.runSync(
        decide(new Release({ orderId, quantity: request, reason: '補正' }), state).pipe(
          Effect.catchTag('ReleaseExceedsReservedError', (error: any): Effect.Effect<void, never, never> =>
            Effect.sync((): void => {
              expect(error.reserved).toBe(reserved)
              expect(error.requested).toBe(request)
            }),
          ),
        ),
      )
    })
  })

  describe('ShipStock', () : any => {
    it.each([
      { reserved: 10, request: 1 },
      { reserved: 10, request: 10 },
    ])('予約済み分を出荷できる (reserved=$reserved request=$request)', ({ reserved, request }: any) : any => {
      const state = stateWithReservation(100, reserved)
      const events = Effect.runSync(decide(new ShipStock({ orderId, quantity: request }), state))
      expect(events).toHaveLength(1)
      expect(events[0]._tag).toBe('StockShipped')
      if (events[0]._tag !== 'StockShipped') {
        throw new Error('test failed')
      }
      expect(events[0].orderId).toBe(orderId)
      expect(events[0].quantity).toBe(request)
    })

    it.each([
      { reserved: 0, request: 1 },
      { reserved: 10, request: 11 },
    ])('予約数超過の出荷は失敗する (reserved=$reserved request=$request)', ({ reserved, request }: any) : any => {
      expect.assertions(2)
      const state = stateWithReservation(100, reserved)
      Effect.runSync(
        decide(new ShipStock({ orderId, quantity: request }), state).pipe(
          Effect.catchTag('ShipExceedsReservedError', (error: any): Effect.Effect<void, never, never> =>
            Effect.sync((): void => {
              expect(error.reserved).toBe(reserved)
              expect(error.requested).toBe(request)
            }),
          ),
        ),
      )
    })
  })
})
