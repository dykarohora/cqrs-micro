import { Schema } from 'effect'

export const InvoiceLineSchema = Schema.Struct({
  description: Schema.String,
  quantity: Schema.Number.pipe(Schema.int(), Schema.greaterThan(0)),
  unitPrice: Schema.Number.pipe(Schema.greaterThanOrEqualTo(0)),
})

export type InvoiceLine = typeof InvoiceLineSchema.Type

export class InvoiceIssued extends Schema.TaggedClass<InvoiceIssued>()('InvoiceIssued', {
  invoiceId: Schema.String,
  orderId: Schema.String,
  invoiceNumber: Schema.String,
  lines: Schema.Array(InvoiceLineSchema),
  totalAmount: Schema.Number,
  currency: Schema.String,
  dueDate: Schema.String,
}) {}

export class InvoicePaid extends Schema.TaggedClass<InvoicePaid>()('InvoicePaid', {
  paidAt: Schema.String,
  paidAmount: Schema.Number,
}) {}

export class InvoiceVoided extends Schema.TaggedClass<InvoiceVoided>()('InvoiceVoided', {
  voidedAt: Schema.String,
  reason: Schema.String,
}) {}

export type InvoiceEvent = InvoiceIssued | InvoicePaid | InvoiceVoided

export const InvoiceEventSchema = Schema.Union(InvoiceIssued, InvoicePaid, InvoiceVoided)
