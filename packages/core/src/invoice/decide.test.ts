import { Effect } from 'effect'
import { describe, expect, it } from 'vitest'
import { fold } from '../shared/decider.js'
import { Issue, Pay, Void } from './commands.js'
import { InvoiceIssued, InvoicePaid, InvoiceVoided } from './events.js'
import { decide, evolve, type InvoiceState, initialState } from './invoice.js'

const invoiceId = 'inv-1'
const orderId = 'o-1'
const invoiceNumber = 'INV-001'
const currency = 'JPY'
const dueDate = '2026-02-28'
type InvoiceLine = { readonly description: string; readonly quantity: number; readonly unitPrice: number }
type NonEmptyLines = readonly [InvoiceLine, ...InvoiceLine[]]

const issuedInvoice = (
  lines: readonly InvoiceLine[] = [{ description: 'Widget x2', quantity: 2, unitPrice: 1000 }],
): InvoiceState =>
  fold(initialState, evolve, [
    new InvoiceIssued({
      invoiceId,
      orderId,
      invoiceNumber,
      lines,
      totalAmount: lines.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0),
      currency,
      dueDate,
    }),
  ])

const paidInvoice = (): InvoiceState =>
  fold(initialState, evolve, [
    new InvoiceIssued({
      invoiceId,
      orderId,
      invoiceNumber,
      lines: [{ description: 'Widget x2', quantity: 2, unitPrice: 1000 }],
      totalAmount: 2000,
      currency,
      dueDate,
    }),
    new InvoicePaid({ paidAt: '2026-02-01T00:00:00.000Z', paidAmount: 2000 }),
  ])

const voidedInvoice = (): InvoiceState =>
  fold(initialState, evolve, [
    new InvoiceIssued({
      invoiceId,
      orderId,
      invoiceNumber,
      lines: [{ description: 'Widget x2', quantity: 2, unitPrice: 1000 }],
      totalAmount: 2000,
      currency,
      dueDate,
    }),
    new InvoiceVoided({ voidedAt: '2026-02-02T00:00:00.000Z', reason: '誤発行' }),
  ])

describe('Invoice decide', () => {
  describe('Issue', () => {
    const issueCases: ReadonlyArray<{ readonly lines: NonEmptyLines; readonly expectedTotal: number }> = [
      {
        lines: [{ description: 'free item', quantity: 1, unitPrice: 0 }],
        expectedTotal: 0,
      },
      {
        lines: [{ description: 'Widget x2', quantity: 2, unitPrice: 1000 }],
        expectedTotal: 2000,
      },
      {
        lines: [
          { description: 'A', quantity: 1, unitPrice: 500 },
          { description: 'B', quantity: 3, unitPrice: 700 },
        ],
        expectedTotal: 2600,
      },
    ]

    it.each(issueCases)('初期状態から InvoiceIssued が生成される (total=$expectedTotal)', ({
      lines,
      expectedTotal,
    }) => {
      const events = Effect.runSync(
        decide(new Issue({ invoiceId, orderId, invoiceNumber, lines, currency, dueDate }), initialState),
      )
      expect(events).toHaveLength(1)
      expect(events[0]._tag).toBe('InvoiceIssued')
      if (events[0]._tag !== 'InvoiceIssued') {
        throw new Error('test failed')
      }
      expect(events[0].invoiceId).toBe(invoiceId)
      expect(events[0].orderId).toBe(orderId)
      expect(events[0].invoiceNumber).toBe(invoiceNumber)
      expect(events[0].lines).toEqual(lines)
      expect(events[0].totalAmount).toBe(expectedTotal)
      expect(events[0].currency).toBe(currency)
      expect(events[0].dueDate).toBe(dueDate)
    })

    it('発行済み状態では InvoiceAlreadyIssuedError で失敗する', () => {
      expect.assertions(1)
      Effect.runSync(
        decide(
          new Issue({
            invoiceId,
            orderId,
            invoiceNumber,
            lines: [{ description: 'X', quantity: 1, unitPrice: 100 }],
            currency,
            dueDate,
          }),
          issuedInvoice(),
        ).pipe(
          Effect.catchTag(
            'InvoiceAlreadyIssuedError',
            (error): Effect.Effect<void, never, never> =>
              Effect.sync((): void => {
                expect(error.invoiceId).toBe(invoiceId)
              }),
          ),
        ),
      )
    })
  })

  describe('Pay', () => {
    it('Issued状態で請求額ちょうどを支払える', () => {
      const events = Effect.runSync(decide(new Pay({ amount: 2000 }), issuedInvoice()))
      expect(events).toHaveLength(1)
      expect(events[0]._tag).toBe('InvoicePaid')
      if (events[0]._tag !== 'InvoicePaid') {
        throw new Error('test failed')
      }
      expect(events[0].paidAmount).toBe(2000)
      expect(events[0].paidAt).toEqual(expect.any(String))
    })

    it.each([1999, 2001])('金額不一致なら PaymentAmountMismatchError で失敗する (amount=%i)', (amount) => {
      expect.assertions(2)
      Effect.runSync(
        decide(new Pay({ amount }), issuedInvoice()).pipe(
          Effect.catchTag(
            'PaymentAmountMismatchError',
            (error): Effect.Effect<void, never, never> =>
              Effect.sync((): void => {
                expect(error.expected).toBe(2000)
                expect(error.actual).toBe(amount)
              }),
          ),
        ),
      )
    })

    it.each([
      { name: 'Paid', state: paidInvoice() },
      { name: 'Voided', state: voidedInvoice() },
    ])('Issued以外(%s)の状態では InvoiceNotIssuedError で失敗する', ({ state }) => {
      expect.assertions(2)
      Effect.runSync(
        decide(new Pay({ amount: 2000 }), state).pipe(
          Effect.catchTag(
            'InvoiceNotIssuedError',
            (error): Effect.Effect<void, never, never> =>
              Effect.sync((): void => {
                expect(error.status).toBe(state.status)
                expect(error.action).toBe('pay')
              }),
          ),
        ),
      )
    })
  })

  describe('Void', () => {
    it('Issued状態で無効化できる', () => {
      const reason = '誤発行'
      const events = Effect.runSync(decide(new Void({ reason }), issuedInvoice()))
      expect(events).toHaveLength(1)
      expect(events[0]._tag).toBe('InvoiceVoided')
      if (events[0]._tag !== 'InvoiceVoided') {
        throw new Error('test failed')
      }
      expect(events[0].reason).toBe(reason)
      expect(events[0].voidedAt).toEqual(expect.any(String))
    })

    it.each([
      { name: 'Paid', state: paidInvoice() },
      { name: 'Voided', state: voidedInvoice() },
    ])('Issued以外(%s)の状態では InvoiceNotIssuedError で失敗する', ({ state }) => {
      expect.assertions(2)
      Effect.runSync(
        decide(new Void({ reason: '取消' }), state).pipe(
          Effect.catchTag(
            'InvoiceNotIssuedError',
            (error): Effect.Effect<void, never, never> =>
              Effect.sync((): void => {
                expect(error.status).toBe(state.status)
                expect(error.action).toBe('void')
              }),
          ),
        ),
      )
    })
  })
})
