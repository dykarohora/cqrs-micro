import { Data } from 'effect'

export class InvoiceNotIssuedError extends Data.TaggedError('InvoiceNotIssuedError')<{
  readonly status: string
  readonly action: string
}> {}

export class PaymentAmountMismatchError extends Data.TaggedError('PaymentAmountMismatchError')<{
  readonly expected: number
  readonly actual: number
}> {}

export class InvoiceAlreadyIssuedError extends Data.TaggedError('InvoiceAlreadyIssuedError')<{
  readonly invoiceId: string
}> {}

export type InvoiceError = InvoiceNotIssuedError | PaymentAmountMismatchError | InvoiceAlreadyIssuedError
