import { Schema } from 'effect'

/** 請求明細のスキーマ。 */
export const InvoiceLineSchema = Schema.Struct({
  description: Schema.String,
  quantity: Schema.Number.pipe(Schema.int(), Schema.greaterThan(0)),
  unitPrice: Schema.Number.pipe(Schema.greaterThanOrEqualTo(0)),
})

/** 請求明細の型。 */
export type InvoiceLine = typeof InvoiceLineSchema.Type

/** 請求書が発行されたことを表すイベント。 */
export class InvoiceIssued extends Schema.TaggedClass<InvoiceIssued>()('InvoiceIssued', {
  invoiceId: Schema.String,
  orderId: Schema.String,
  invoiceNumber: Schema.String,
  lines: Schema.Array(InvoiceLineSchema),
  totalAmount: Schema.Number,
  currency: Schema.String,
  dueDate: Schema.String,
}) {}

/** 請求書が支払われたことを表すイベント。 */
export class InvoicePaid extends Schema.TaggedClass<InvoicePaid>()('InvoicePaid', {
  paidAt: Schema.String,
  paidAmount: Schema.Number,
}) {}

/** 請求書が取り消されたことを表すイベント。 */
export class InvoiceVoided extends Schema.TaggedClass<InvoiceVoided>()('InvoiceVoided', {
  voidedAt: Schema.String,
  reason: Schema.String,
}) {}

/** 請求書集約で発生しうるイベントの直和型。 */
export type InvoiceEvent = InvoiceIssued | InvoicePaid | InvoiceVoided

/** 請求書イベントのデコード/エンコード用スキーマ。 */
export const InvoiceEventSchema = Schema.Union(InvoiceIssued, InvoicePaid, InvoiceVoided)
