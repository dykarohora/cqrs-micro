import { Effect } from 'effect'
import { describe, expect, it } from 'vitest'
import { fold } from '../shared/decider.js'
import { Issue, Pay, Void } from './commands.js'
import { InvoiceIssued } from './events.js'
import { decide, evolve, initialState } from './invoice.js'

const sampleLines = [{ description: 'Widget x2', quantity: 2, unitPrice: 1000 }] as const

const issuedInvoice = () =>
  fold(initialState, evolve, [
    new InvoiceIssued({
      invoiceId: 'inv-1',
      orderId: 'o-1',
      invoiceNumber: 'INV-001',
      lines: sampleLines,
      totalAmount: 2000,
      currency: 'JPY',
      dueDate: '2026-02-28',
    }),
  ])

describe('Invoice decide', () => {
  describe('Issue', () => {
    it('初期状態から InvoiceIssued が生成される', () => {
      const events = Effect.runSync(
        decide(
          new Issue({
            invoiceId: 'inv-1',
            orderId: 'o-1',
            invoiceNumber: 'INV-001',
            lines: sampleLines,
            currency: 'JPY',
            dueDate: '2026-02-28',
          }),
          initialState,
        ),
      )
      expect(events).toHaveLength(1)
      expect(events[0]._tag).toBe('InvoiceIssued')
      if (events[0]._tag === 'InvoiceIssued') {
        expect(events[0].totalAmount).toBe(2000)
      }
    })

    it('発行済み状態では失敗する', () => {
      const result = Effect.runSyncExit(
        decide(
          new Issue({
            invoiceId: 'inv-1',
            orderId: 'o-1',
            invoiceNumber: 'INV-001',
            lines: sampleLines,
            currency: 'JPY',
            dueDate: '2026-02-28',
          }),
          issuedInvoice(),
        ),
      )
      expect(result._tag).toBe('Failure')
    })
  })

  describe('Pay', () => {
    it('Issued状態で正しい金額を支払える', () => {
      const events = Effect.runSync(decide(new Pay({ amount: 2000 }), issuedInvoice()))
      expect(events).toHaveLength(1)
      expect(events[0]._tag).toBe('InvoicePaid')
    })

    it('金額が一致しなければ失敗する', () => {
      const result = Effect.runSyncExit(decide(new Pay({ amount: 1500 }), issuedInvoice()))
      expect(result._tag).toBe('Failure')
    })

    it('Issued以外の状態では失敗する', () => {
      const paidInvoice = fold(initialState, evolve, [
        new InvoiceIssued({
          invoiceId: 'inv-1',
          orderId: 'o-1',
          invoiceNumber: 'INV-001',
          lines: sampleLines,
          totalAmount: 2000,
          currency: 'JPY',
          dueDate: '2026-02-28',
        }),
        { _tag: 'InvoicePaid' as const, paidAt: '2026-02-01T00:00:00.000Z', paidAmount: 2000 },
      ])
      const result = Effect.runSyncExit(decide(new Pay({ amount: 2000 }), paidInvoice))
      expect(result._tag).toBe('Failure')
    })
  })

  describe('Void', () => {
    it('Issued状態で無効化できる', () => {
      const events = Effect.runSync(decide(new Void({ reason: '誤発行' }), issuedInvoice()))
      expect(events).toHaveLength(1)
      expect(events[0]._tag).toBe('InvoiceVoided')
    })

    it('Issued以外の状態では失敗する', () => {
      const paidInvoice = fold(initialState, evolve, [
        new InvoiceIssued({
          invoiceId: 'inv-1',
          orderId: 'o-1',
          invoiceNumber: 'INV-001',
          lines: sampleLines,
          totalAmount: 2000,
          currency: 'JPY',
          dueDate: '2026-02-28',
        }),
        { _tag: 'InvoicePaid' as const, paidAt: '2026-02-01T00:00:00.000Z', paidAmount: 2000 },
      ])
      const result = Effect.runSyncExit(decide(new Void({ reason: '取消' }), paidInvoice))
      expect(result._tag).toBe('Failure')
    })
  })
})
