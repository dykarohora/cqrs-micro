import { Effect } from 'effect'
import { describe, expect, it } from 'vitest'
import { fold } from '../shared/decider.js'
import { CreateOrder, AddLine, Confirm, Ship, Cancel } from './commands.js'
import { OrderCreated, OrderLineAdded, OrderConfirmed } from './events.js'
import { decide, evolve, initialState } from './order.js'

const draftOrder = () =>
  fold(initialState, evolve, [new OrderCreated({ orderId: 'o-1', customerId: 'c-1', orderNumber: 'ORD-001' })])

const draftOrderWithLine = () =>
  fold(initialState, evolve, [
    new OrderCreated({ orderId: 'o-1', customerId: 'c-1', orderNumber: 'ORD-001' }),
    new OrderLineAdded({ lineId: 'l-1', productId: 'p-1', productName: 'Widget', quantity: 2, unitPrice: 1000 }),
  ])

const confirmedOrder = () =>
  fold(initialState, evolve, [
    new OrderCreated({ orderId: 'o-1', customerId: 'c-1', orderNumber: 'ORD-001' }),
    new OrderLineAdded({ lineId: 'l-1', productId: 'p-1', productName: 'Widget', quantity: 2, unitPrice: 1000 }),
    new OrderConfirmed({ confirmedAt: '2026-01-01T00:00:00.000Z' }),
  ])

describe('Order decide', () => {
  describe('CreateOrder', () => {
    it('初期状態から OrderCreated が生成される', () => {
      const events = Effect.runSync(
        decide(new CreateOrder({ orderId: 'o-1', customerId: 'c-1', orderNumber: 'ORD-001' }), initialState),
      )
      expect(events).toHaveLength(1)
      expect(events[0]._tag).toBe('OrderCreated')
    })

    it('作成済み状態では失敗する', () => {
      const result = Effect.runSyncExit(
        decide(new CreateOrder({ orderId: 'o-1', customerId: 'c-1', orderNumber: 'ORD-001' }), draftOrder()),
      )
      expect(result._tag).toBe('Failure')
    })
  })

  describe('AddLine', () => {
    it('Draft状態で明細を追加できる', () => {
      const events = Effect.runSync(
        decide(
          new AddLine({ lineId: 'l-1', productId: 'p-1', productName: 'Widget', quantity: 2, unitPrice: 1000 }),
          draftOrder(),
        ),
      )
      expect(events).toHaveLength(1)
      expect(events[0]._tag).toBe('OrderLineAdded')
    })

    it('Confirmed状態では失敗する', () => {
      const result = Effect.runSyncExit(
        decide(
          new AddLine({ lineId: 'l-2', productId: 'p-2', productName: 'Gadget', quantity: 1, unitPrice: 500 }),
          confirmedOrder(),
        ),
      )
      expect(result._tag).toBe('Failure')
    })
  })

  describe('Confirm', () => {
    it('Draft + 明細ありで確定できる', () => {
      const events = Effect.runSync(decide(new Confirm({}), draftOrderWithLine()))
      expect(events).toHaveLength(1)
      expect(events[0]._tag).toBe('OrderConfirmed')
    })

    it('明細なしでは失敗する', () => {
      const result = Effect.runSyncExit(decide(new Confirm({}), draftOrder()))
      expect(result._tag).toBe('Failure')
    })

    it('Confirmed状態では失敗する', () => {
      const result = Effect.runSyncExit(decide(new Confirm({}), confirmedOrder()))
      expect(result._tag).toBe('Failure')
    })
  })

  describe('Ship', () => {
    it('Confirmed状態で出荷できる', () => {
      const events = Effect.runSync(decide(new Ship({ trackingNumber: 'TRACK-001' }), confirmedOrder()))
      expect(events).toHaveLength(1)
      expect(events[0]._tag).toBe('OrderShipped')
    })

    it('Draft状態では失敗する', () => {
      const result = Effect.runSyncExit(decide(new Ship({ trackingNumber: 'TRACK-001' }), draftOrderWithLine()))
      expect(result._tag).toBe('Failure')
    })
  })

  describe('Cancel', () => {
    it('Draft状態でキャンセルできる', () => {
      const events = Effect.runSync(decide(new Cancel({ reason: '気が変わった' }), draftOrder()))
      expect(events).toHaveLength(1)
      expect(events[0]._tag).toBe('OrderCancelled')
    })

    it('Confirmed状態でもキャンセルできる', () => {
      const events = Effect.runSync(decide(new Cancel({ reason: '在庫切れ' }), confirmedOrder()))
      expect(events).toHaveLength(1)
      expect(events[0]._tag).toBe('OrderCancelled')
    })

    it('Shipped後はキャンセルできない', () => {
      const shippedOrder = fold(initialState, evolve, [
        new OrderCreated({ orderId: 'o-1', customerId: 'c-1', orderNumber: 'ORD-001' }),
        new OrderLineAdded({ lineId: 'l-1', productId: 'p-1', productName: 'Widget', quantity: 2, unitPrice: 1000 }),
        new OrderConfirmed({ confirmedAt: '2026-01-01T00:00:00.000Z' }),
        { _tag: 'OrderShipped' as const, shippedAt: '2026-01-02T00:00:00.000Z', trackingNumber: 'TRACK-001' },
      ])
      const result = Effect.runSyncExit(decide(new Cancel({ reason: '返品' }), shippedOrder))
      expect(result._tag).toBe('Failure')
    })
  })
})
