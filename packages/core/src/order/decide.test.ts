import { Effect } from 'effect'
import { describe, expect, it } from 'vitest'
import { fold } from '../shared/decider.js'
import { AddLine, Cancel, Confirm, CreateOrder, Ship } from './commands.js'
import { OrderCancelled, OrderConfirmed, OrderCreated, OrderLineAdded, OrderShipped } from './events.js'
import { decide, evolve, initialState, type OrderState } from './order.js'

const orderId = 'o-1'
const customerId = 'c-1'
const orderNumber = 'ORD-001'
const trackingNumber = 'TRACK-001'

const draftOrder = (): OrderState =>
  fold(initialState, evolve, [new OrderCreated({ orderId, customerId, orderNumber })])

const draftOrderWithLine = (quantity = 2, unitPrice = 1000): OrderState =>
  fold(initialState, evolve, [
    new OrderCreated({ orderId, customerId, orderNumber }),
    new OrderLineAdded({ lineId: 'l-1', productId: 'p-1', productName: 'Widget', quantity, unitPrice }),
  ])

const confirmedOrder = (): OrderState =>
  fold(initialState, evolve, [
    new OrderCreated({ orderId, customerId, orderNumber }),
    new OrderLineAdded({ lineId: 'l-1', productId: 'p-1', productName: 'Widget', quantity: 2, unitPrice: 1000 }),
    new OrderConfirmed({ confirmedAt: '2026-01-01T00:00:00.000Z' }),
  ])

const cancelledOrder = (): OrderState =>
  fold(initialState, evolve, [
    new OrderCreated({ orderId, customerId, orderNumber }),
    new OrderCancelled({ cancelledAt: '2026-01-03T00:00:00.000Z', reason: '顧客都合' }),
  ])

const shippedOrder = (): OrderState =>
  fold(initialState, evolve, [
    new OrderCreated({ orderId, customerId, orderNumber }),
    new OrderLineAdded({ lineId: 'l-1', productId: 'p-1', productName: 'Widget', quantity: 2, unitPrice: 1000 }),
    new OrderConfirmed({ confirmedAt: '2026-01-01T00:00:00.000Z' }),
    new OrderShipped({ shippedAt: '2026-01-02T00:00:00.000Z', trackingNumber }),
  ])

describe('Order decide', () => {
  describe('CreateOrder', () => {
    it('初期状態から OrderCreated が生成される', () => {
      const events = Effect.runSync(decide(new CreateOrder({ orderId, customerId, orderNumber }), initialState))
      expect(events).toHaveLength(1)
      expect(events[0]._tag).toBe('OrderCreated')
      if (events[0]._tag !== 'OrderCreated') {
        throw new Error('test failed')
      }
      expect(events[0].orderId).toBe(orderId)
      expect(events[0].customerId).toBe(customerId)
      expect(events[0].orderNumber).toBe(orderNumber)
    })

    it('作成済み状態では OrderAlreadyCreatedError で失敗する', () => {
      expect.assertions(1)
      Effect.runSync(
        decide(new CreateOrder({ orderId, customerId, orderNumber }), draftOrder()).pipe(
          Effect.catchTag(
            'OrderAlreadyCreatedError',
            (error): Effect.Effect<void, never, never> =>
              Effect.sync((): void => {
                expect(error.orderId).toBe(orderId)
              }),
          ),
        ),
      )
    })
  })

  describe('AddLine', () => {
    it.each([
      { quantity: 1, unitPrice: 0 },
      { quantity: 2, unitPrice: 1000 },
    ])('Draft状態で明細を追加できる (quantity=$quantity unitPrice=$unitPrice)', ({ quantity, unitPrice }) => {
      const events = Effect.runSync(
        decide(
          new AddLine({ lineId: 'l-1', productId: 'p-1', productName: 'Widget', quantity, unitPrice }),
          draftOrder(),
        ),
      )
      expect(events).toHaveLength(1)
      expect(events[0]._tag).toBe('OrderLineAdded')
      if (events[0]._tag !== 'OrderLineAdded') {
        throw new Error('test failed')
      }
      expect(events[0].lineId).toBe('l-1')
      expect(events[0].productId).toBe('p-1')
      expect(events[0].productName).toBe('Widget')
      expect(events[0].quantity).toBe(quantity)
      expect(events[0].unitPrice).toBe(unitPrice)
    })

    it.each([
      { name: 'Confirmed', state: confirmedOrder(), status: 'Confirmed' },
      { name: 'Cancelled', state: cancelledOrder(), status: 'Cancelled' },
    ])('Draft以外(%s)では OrderNotDraftError で失敗する', ({ state, status }) => {
      expect.assertions(2)
      Effect.runSync(
        decide(
          new AddLine({ lineId: 'l-2', productId: 'p-2', productName: 'Gadget', quantity: 1, unitPrice: 500 }),
          state,
        ).pipe(
          Effect.catchTag(
            'OrderNotDraftError',
            (error): Effect.Effect<void, never, never> =>
              Effect.sync((): void => {
                expect(error.status).toBe(status)
                expect(error.action).toBe('addLine')
              }),
          ),
        ),
      )
    })
  })

  describe('Confirm', () => {
    it('Draft + 明細ありで確定できる', () => {
      const events = Effect.runSync(decide(new Confirm({}), draftOrderWithLine()))
      expect(events).toHaveLength(1)
      expect(events[0]._tag).toBe('OrderConfirmed')
      if (events[0]._tag !== 'OrderConfirmed') {
        throw new Error('test failed')
      }
      expect(events[0].confirmedAt).toEqual(expect.any(String))
    })

    it('明細なしでは NoLinesError で失敗する', () => {
      expect.assertions(1)
      Effect.runSync(
        decide(new Confirm({}), draftOrder()).pipe(
          Effect.catchTag(
            'NoLinesError',
            (error): Effect.Effect<void, never, never> =>
              Effect.sync((): void => {
                expect(error._tag).toBe('NoLinesError')
              }),
          ),
        ),
      )
    })

    it('Draft以外では OrderNotDraftError で失敗する', () => {
      expect.assertions(2)
      Effect.runSync(
        decide(new Confirm({}), confirmedOrder()).pipe(
          Effect.catchTag(
            'OrderNotDraftError',
            (error): Effect.Effect<void, never, never> =>
              Effect.sync((): void => {
                expect(error.status).toBe('Confirmed')
                expect(error.action).toBe('confirm')
              }),
          ),
        ),
      )
    })
  })

  describe('Ship', () => {
    it('Confirmed状態で出荷できる', () => {
      const events = Effect.runSync(decide(new Ship({ trackingNumber }), confirmedOrder()))
      expect(events).toHaveLength(1)
      expect(events[0]._tag).toBe('OrderShipped')
      if (events[0]._tag !== 'OrderShipped') {
        throw new Error('test failed')
      }
      expect(events[0].trackingNumber).toBe(trackingNumber)
      expect(events[0].shippedAt).toEqual(expect.any(String))
    })

    it.each([
      { name: 'Draft', state: draftOrderWithLine(), status: 'Draft' },
      { name: 'Cancelled', state: cancelledOrder(), status: 'Cancelled' },
    ])('Confirmed以外(%s)では OrderNotConfirmedError で失敗する', ({ state, status }) => {
      expect.assertions(1)
      Effect.runSync(
        decide(new Ship({ trackingNumber }), state).pipe(
          Effect.catchTag(
            'OrderNotConfirmedError',
            (error): Effect.Effect<void, never, never> =>
              Effect.sync((): void => {
                expect(error.status).toBe(status)
              }),
          ),
        ),
      )
    })
  })

  describe('Cancel', () => {
    it.each([
      { state: draftOrder(), reason: '気が変わった' },
      { state: confirmedOrder(), reason: '在庫切れ' },
    ])('キャンセル可能状態でキャンセルできる (reason=$reason)', ({ state, reason }) => {
      const events = Effect.runSync(decide(new Cancel({ reason }), state))
      expect(events).toHaveLength(1)
      expect(events[0]._tag).toBe('OrderCancelled')
      if (events[0]._tag !== 'OrderCancelled') {
        throw new Error('test failed')
      }
      expect(events[0].reason).toBe(reason)
      expect(events[0].cancelledAt).toEqual(expect.any(String))
    })

    it.each([
      { name: 'Initial', state: initialState, status: 'Initial' },
      { name: 'Shipped', state: shippedOrder(), status: 'Shipped' },
    ])('取消不可状態(%s)では OrderNotCancellableError で失敗する', ({ state, status }) => {
      expect.assertions(1)
      Effect.runSync(
        decide(new Cancel({ reason: '返品' }), state).pipe(
          Effect.catchTag(
            'OrderNotCancellableError',
            (error): Effect.Effect<void, never, never> =>
              Effect.sync((): void => {
                expect(error.status).toBe(status)
              }),
          ),
        ),
      )
    })
  })
})
