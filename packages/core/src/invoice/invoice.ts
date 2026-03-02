import { Effect } from 'effect'
import type { InvoiceCommand } from './commands.js'
import type { InvoiceEvent } from './events.js'
import type { InvoiceLine } from './events.js'
import { InvoiceIssued, InvoicePaid, InvoiceVoided } from './events.js'
import { InvoiceNotIssuedError, PaymentAmountMismatchError, InvoiceAlreadyIssuedError } from './errors.js'
import type { InvoiceError } from './errors.js'

/** 請求書の状態種別。 */
export type InvoiceStatus = 'Initial' | 'Issued' | 'Paid' | 'Voided'

/** 請求書集約の状態。 */
export interface InvoiceState {
  readonly id: string
  readonly orderId: string
  readonly invoiceNumber: string
  readonly status: InvoiceStatus
  readonly lines: readonly InvoiceLine[]
  readonly totalAmount: number
  readonly currency: string
  readonly dueDate: string
  readonly paidAt: string | null
  readonly voidedAt: string | null
  readonly voidReason: string | null
}

/** 請求書集約の初期状態。 */
export const initialState: InvoiceState = {
  id: '',
  orderId: '',
  invoiceNumber: '',
  status: 'Initial',
  lines: [],
  totalAmount: 0,
  currency: '',
  dueDate: '',
  paidAt: null,
  voidedAt: null,
  voidReason: null,
}

/** 請求書コマンドを評価して新しいイベントを決定する。 */
export const decide = (
  command: InvoiceCommand,
  state: InvoiceState,
): Effect.Effect<readonly InvoiceEvent[], InvoiceError> => {
  switch (command._tag) {
    case 'Issue': {
      if (state.status !== 'Initial') {
        return Effect.fail(new InvoiceAlreadyIssuedError({ invoiceId: state.id }))
      }
      const totalAmount = command.lines.reduce<number>(
        (sum, line: any) : any => sum + line.quantity * line.unitPrice,
        0,
      )
      return Effect.succeed([
        new InvoiceIssued({
          invoiceId: command.invoiceId,
          orderId: command.orderId,
          invoiceNumber: command.invoiceNumber,
          lines: command.lines,
          totalAmount,
          currency: command.currency,
          dueDate: command.dueDate,
        }),
      ])
    }
    case 'Pay':
      if (state.status !== 'Issued') {
        return Effect.fail(new InvoiceNotIssuedError({ status: state.status, action: 'pay' }))
      }
      if (command.amount !== state.totalAmount) {
        return Effect.fail(new PaymentAmountMismatchError({ expected: state.totalAmount, actual: command.amount }))
      }
      return Effect.succeed([new InvoicePaid({ paidAt: new Date().toISOString(), paidAmount: command.amount })])
    case 'Void':
      if (state.status !== 'Issued') {
        return Effect.fail(new InvoiceNotIssuedError({ status: state.status, action: 'void' }))
      }
      return Effect.succeed([new InvoiceVoided({ voidedAt: new Date().toISOString(), reason: command.reason })])
  }
}

/** 請求書イベントを状態へ反映する。 */
export const evolve = (state: InvoiceState, event: InvoiceEvent): InvoiceState => {
  switch (event._tag) {
    case 'InvoiceIssued':
      return {
        ...state,
        id: event.invoiceId,
        orderId: event.orderId,
        invoiceNumber: event.invoiceNumber,
        status: 'Issued',
        lines: event.lines,
        totalAmount: event.totalAmount,
        currency: event.currency,
        dueDate: event.dueDate,
      }
    case 'InvoicePaid':
      return { ...state, status: 'Paid', paidAt: event.paidAt }
    case 'InvoiceVoided':
      return { ...state, status: 'Voided', voidedAt: event.voidedAt, voidReason: event.reason }
  }
}
