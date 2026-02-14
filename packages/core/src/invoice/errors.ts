import { Data } from 'effect'

export class InvoiceNotIssuedError extends Data.TaggedError('InvoiceNotIssuedError')<{
  readonly status: string
  readonly action: string
}> {}

export class PaymentAmountMismatchError extends Data.TaggedError('PaymentAmountMismatchError')<{
  readonly expected: number
  readonly actual: number
}> {}

export type InvoiceError = InvoiceNotIssuedError | PaymentAmountMismatchError
