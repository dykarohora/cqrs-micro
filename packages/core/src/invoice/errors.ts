import { Data } from 'effect'

/** 発行済み以外の状態で支払い/取消を行ったときのエラー。 */
export class InvoiceNotIssuedError extends Data.TaggedError('InvoiceNotIssuedError')<{
  readonly status: string
  readonly action: string
}> {}

/** 支払金額が請求額と一致しないときのエラー。 */
export class PaymentAmountMismatchError extends Data.TaggedError('PaymentAmountMismatchError')<{
  readonly expected: number
  readonly actual: number
}> {}

/** 既に発行済みの請求書へ再度発行を試みたときのエラー。 */
export class InvoiceAlreadyIssuedError extends Data.TaggedError('InvoiceAlreadyIssuedError')<{
  readonly invoiceId: string
}> {}

/** 請求書集約で発生しうるドメインエラーの直和型。 */
export type InvoiceError = InvoiceNotIssuedError | PaymentAmountMismatchError | InvoiceAlreadyIssuedError
