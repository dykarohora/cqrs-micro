import { describe, expect, it } from 'vitest'
import { fold } from '../shared/decider.js'
import { StockReceived, StockReleased, StockReserved, StockShipped } from './events.js'
import { available, evolve, initialState } from './inventory.js'

describe('Inventory evolve', () : any => {
  it('initialState はゼロ在庫', () : any => {
    expect(initialState.quantityOnHand).toBe(0)
    expect(initialState.quantityReserved).toBe(0)
    expect(available(initialState)).toBe(0)
  })

  it('StockReceived で在庫が増える', () : any => {
    const state = evolve(
      initialState,
      new StockReceived({ warehouseId: 'wh-01', productId: 'prod-01', quantity: 100, reference: 'PO-001' }),
    )
    expect(state.warehouseId).toBe('wh-01')
    expect(state.productId).toBe('prod-01')
    expect(state.quantityOnHand).toBe(100)
    expect(available(state)).toBe(100)
  })

  it('StockReceived を複数回適用すると在庫が加算される', () : any => {
    const state = fold(initialState, evolve, [
      new StockReceived({ warehouseId: 'wh-01', productId: 'prod-01', quantity: 100, reference: 'PO-001' }),
      new StockReceived({ warehouseId: 'wh-01', productId: 'prod-01', quantity: 50, reference: 'PO-002' }),
    ])
    expect(state.quantityOnHand).toBe(150)
  })

  it('StockReserved で予約数が増える', () : any => {
    const state = fold(initialState, evolve, [
      new StockReceived({ warehouseId: 'wh-01', productId: 'prod-01', quantity: 100, reference: 'PO-001' }),
      new StockReserved({ orderId: 'order-01', quantity: 30 }),
    ])
    expect(state.quantityOnHand).toBe(100)
    expect(state.quantityReserved).toBe(30)
    expect(available(state)).toBe(70)
  })

  it('StockReleased で予約数が減る', () : any => {
    const state = fold(initialState, evolve, [
      new StockReceived({ warehouseId: 'wh-01', productId: 'prod-01', quantity: 100, reference: 'PO-001' }),
      new StockReserved({ orderId: 'order-01', quantity: 30 }),
      new StockReleased({ orderId: 'order-01', quantity: 30, reason: 'キャンセル' }),
    ])
    expect(state.quantityReserved).toBe(0)
    expect(available(state)).toBe(100)
  })

  it('StockShipped で在庫と予約数の両方が減る', () : any => {
    const state = fold(initialState, evolve, [
      new StockReceived({ warehouseId: 'wh-01', productId: 'prod-01', quantity: 100, reference: 'PO-001' }),
      new StockReserved({ orderId: 'order-01', quantity: 30 }),
      new StockShipped({ orderId: 'order-01', quantity: 30 }),
    ])
    expect(state.quantityOnHand).toBe(70)
    expect(state.quantityReserved).toBe(0)
    expect(available(state)).toBe(70)
  })
})
