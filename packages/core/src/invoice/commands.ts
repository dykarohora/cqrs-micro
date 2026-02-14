import { Schema } from 'effect'
import { InvoiceLineSchema } from './events.js'

export class Issue extends Schema.TaggedClass<Issue>()('Issue', {
  invoiceId: Schema.String,
  orderId: Schema.String,
  invoiceNumber: Schema.String,
  lines: Schema.NonEmptyArray(InvoiceLineSchema),
  currency: Schema.String,
  dueDate: Schema.String,
}) {}

export class Pay extends Schema.TaggedClass<Pay>()('Pay', {
  amount: Schema.Number.pipe(Schema.greaterThan(0)),
}) {}

export class Void extends Schema.TaggedClass<Void>()('Void', {
  reason: Schema.String,
}) {}

export type InvoiceCommand = Issue | Pay | Void

export const InvoiceCommandSchema = Schema.Union(Issue, Pay, Void)
