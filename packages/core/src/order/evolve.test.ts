import { describe, expect, it } from 'vitest'
import { fold } from '../shared/decider.js'
import { OrderCreated, OrderLineAdded, OrderConfirmed, OrderShipped, OrderCancelled } from './events.js'
import { evolve, initialState } from './order.js'

describe('Order evolve', () : any => {
  it('initialState は Initial ステータス', () : any => {
    expect(initialState.status).toBe('Initial')
    expect(initialState.lines).toEqual([])
  })

  it('OrderCreated で Draft になる', () : any => {
    const state = evolve(
      initialState,
      new OrderCreated({ orderId: 'o-1', customerId: 'c-1', orderNumber: 'ORD-001' }),
    )
    expect(state.id).toBe('o-1')
    expect(state.customerId).toBe('c-1')
    expect(state.orderNumber).toBe('ORD-001')
    expect(state.status).toBe('Draft')
  })

  it('OrderLineAdded で明細が追加される', () : any => {
    const state = fold(initialState, evolve, [
      new OrderCreated({ orderId: 'o-1', customerId: 'c-1', orderNumber: 'ORD-001' }),
      new OrderLineAdded({ lineId: 'l-1', productId: 'p-1', productName: 'Widget', quantity: 2, unitPrice: 1000 }),
    ])
    expect(state.lines).toHaveLength(1)
    expect(state.lines[0].productName).toBe('Widget')
    expect(state.lines[0].quantity).toBe(2)
    expect(state.lines[0].unitPrice).toBe(1000)
  })

  it('OrderConfirmed で Confirmed になる', () : any => {
    const state = fold(initialState, evolve, [
      new OrderCreated({ orderId: 'o-1', customerId: 'c-1', orderNumber: 'ORD-001' }),
      new OrderLineAdded({ lineId: 'l-1', productId: 'p-1', productName: 'Widget', quantity: 2, unitPrice: 1000 }),
      new OrderConfirmed({ confirmedAt: '2026-01-01T00:00:00.000Z' }),
    ])
    expect(state.status).toBe('Confirmed')
    expect(state.confirmedAt).toBe('2026-01-01T00:00:00.000Z')
  })

  it('OrderShipped で Shipped になる', () : any => {
    const state = fold(initialState, evolve, [
      new OrderCreated({ orderId: 'o-1', customerId: 'c-1', orderNumber: 'ORD-001' }),
      new OrderLineAdded({ lineId: 'l-1', productId: 'p-1', productName: 'Widget', quantity: 2, unitPrice: 1000 }),
      new OrderConfirmed({ confirmedAt: '2026-01-01T00:00:00.000Z' }),
      new OrderShipped({ shippedAt: '2026-01-02T00:00:00.000Z', trackingNumber: 'TRACK-001' }),
    ])
    expect(state.status).toBe('Shipped')
    expect(state.shippedAt).toBe('2026-01-02T00:00:00.000Z')
    expect(state.trackingNumber).toBe('TRACK-001')
  })

  it('OrderCancelled で Cancelled になる', () : any => {
    const state = fold(initialState, evolve, [
      new OrderCreated({ orderId: 'o-1', customerId: 'c-1', orderNumber: 'ORD-001' }),
      new OrderCancelled({ cancelledAt: '2026-01-01T00:00:00.000Z', reason: '気が変わった' }),
    ])
    expect(state.status).toBe('Cancelled')
    expect(state.cancelledAt).toBe('2026-01-01T00:00:00.000Z')
    expect(state.cancellationReason).toBe('気が変わった')
  })
})
