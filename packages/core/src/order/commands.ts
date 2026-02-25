import { Schema } from 'effect'

/** 注文作成コマンド。 */
export class CreateOrder extends Schema.TaggedClass<CreateOrder>()('CreateOrder', {
  orderId: Schema.String,
  customerId: Schema.String,
  orderNumber: Schema.String,
}) {}

/** 注文明細追加コマンド。 */
export class AddLine extends Schema.TaggedClass<AddLine>()('AddLine', {
  lineId: Schema.String,
  productId: Schema.String,
  productName: Schema.String,
  quantity: Schema.Number.pipe(Schema.int(), Schema.greaterThan(0)),
  unitPrice: Schema.Number.pipe(Schema.greaterThanOrEqualTo(0)),
}) {}

/** 注文確定コマンド。 */
export class Confirm extends Schema.TaggedClass<Confirm>()('Confirm', {}) {}

/** 注文出荷コマンド。 */
export class Ship extends Schema.TaggedClass<Ship>()('Ship', {
  trackingNumber: Schema.String,
}) {}

/** 注文取消コマンド。 */
export class Cancel extends Schema.TaggedClass<Cancel>()('Cancel', {
  reason: Schema.String,
}) {}

/** 注文集約が受け付けるコマンドの直和型。 */
export type OrderCommand = CreateOrder | AddLine | Confirm | Ship | Cancel

/** 注文コマンドのデコード/エンコード用スキーマ。 */
export const OrderCommandSchema = Schema.Union(CreateOrder, AddLine, Confirm, Ship, Cancel)
