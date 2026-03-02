import { describe, expect, it } from 'vitest'
import { fold } from '../shared/decider.js'
import { InvoiceIssued, InvoicePaid, InvoiceVoided } from './events.js'
import { evolve, initialState } from './invoice.js'

const sampleLines = [{ description: 'Widget x2', quantity: 2, unitPrice: 1000 }]

describe('Invoice evolve', () : any => {
  it('initialState は Initial ステータス', () : any => {
    expect(initialState.status).toBe('Initial')
  })

  it('InvoiceIssued で Issued になる', () : any => {
    const state = evolve(
      initialState,
      new InvoiceIssued({
        invoiceId: 'inv-1',
        orderId: 'o-1',
        invoiceNumber: 'INV-001',
        lines: sampleLines,
        totalAmount: 2000,
        currency: 'JPY',
        dueDate: '2026-02-28',
      }),
    )
    expect(state.id).toBe('inv-1')
    expect(state.orderId).toBe('o-1')
    expect(state.invoiceNumber).toBe('INV-001')
    expect(state.status).toBe('Issued')
    expect(state.totalAmount).toBe(2000)
    expect(state.currency).toBe('JPY')
    expect(state.dueDate).toBe('2026-02-28')
    expect(state.lines).toHaveLength(1)
  })

  it('InvoicePaid で Paid になる', () : any => {
    const state = fold(initialState, evolve, [
      new InvoiceIssued({
        invoiceId: 'inv-1',
        orderId: 'o-1',
        invoiceNumber: 'INV-001',
        lines: sampleLines,
        totalAmount: 2000,
        currency: 'JPY',
        dueDate: '2026-02-28',
      }),
      new InvoicePaid({ paidAt: '2026-02-15T00:00:00.000Z', paidAmount: 2000 }),
    ])
    expect(state.status).toBe('Paid')
    expect(state.paidAt).toBe('2026-02-15T00:00:00.000Z')
  })

  it('InvoiceVoided で Voided になる', () : any => {
    const state = fold(initialState, evolve, [
      new InvoiceIssued({
        invoiceId: 'inv-1',
        orderId: 'o-1',
        invoiceNumber: 'INV-001',
        lines: sampleLines,
        totalAmount: 2000,
        currency: 'JPY',
        dueDate: '2026-02-28',
      }),
      new InvoiceVoided({ voidedAt: '2026-02-10T00:00:00.000Z', reason: '誤発行' }),
    ])
    expect(state.status).toBe('Voided')
    expect(state.voidedAt).toBe('2026-02-10T00:00:00.000Z')
    expect(state.voidReason).toBe('誤発行')
  })
})
