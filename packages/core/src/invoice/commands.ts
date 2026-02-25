import { Schema } from 'effect'
import { InvoiceLineSchema } from './events.js'

/** 請求書発行コマンド。 */
export class Issue extends Schema.TaggedClass<Issue>()('Issue', {
  invoiceId: Schema.String,
  orderId: Schema.String,
  invoiceNumber: Schema.String,
  lines: Schema.NonEmptyArray(InvoiceLineSchema),
  currency: Schema.String,
  dueDate: Schema.String,
}) {}

/** 請求書支払いコマンド。 */
export class Pay extends Schema.TaggedClass<Pay>()('Pay', {
  amount: Schema.Number.pipe(Schema.greaterThan(0)),
}) {}

/** 請求書取消コマンド。 */
export class Void extends Schema.TaggedClass<Void>()('Void', {
  reason: Schema.String,
}) {}

/** 請求書集約が受け付けるコマンドの直和型。 */
export type InvoiceCommand = Issue | Pay | Void

/** 請求書コマンドのデコード/エンコード用スキーマ。 */
export const InvoiceCommandSchema = Schema.Union(Issue, Pay, Void)
