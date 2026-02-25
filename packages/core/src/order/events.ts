import { Schema } from 'effect'

/** 注文作成が完了したことを表すイベント。 */
export class OrderCreated extends Schema.TaggedClass<OrderCreated>()('OrderCreated', {
  orderId: Schema.String,
  customerId: Schema.String,
  orderNumber: Schema.String,
}) {}

/** 注文明細追加が完了したことを表すイベント。 */
export class OrderLineAdded extends Schema.TaggedClass<OrderLineAdded>()('OrderLineAdded', {
  lineId: Schema.String,
  productId: Schema.String,
  productName: Schema.String,
  quantity: Schema.Number,
  unitPrice: Schema.Number,
}) {}

/** 注文確定が完了したことを表すイベント。 */
export class OrderConfirmed extends Schema.TaggedClass<OrderConfirmed>()('OrderConfirmed', {
  confirmedAt: Schema.String,
}) {}

/** 注文出荷が完了したことを表すイベント。 */
export class OrderShipped extends Schema.TaggedClass<OrderShipped>()('OrderShipped', {
  shippedAt: Schema.String,
  trackingNumber: Schema.String,
}) {}

/** 注文取消が完了したことを表すイベント。 */
export class OrderCancelled extends Schema.TaggedClass<OrderCancelled>()('OrderCancelled', {
  cancelledAt: Schema.String,
  reason: Schema.String,
}) {}

/** 注文集約で発生しうるイベントの直和型。 */
export type OrderEvent = OrderCreated | OrderLineAdded | OrderConfirmed | OrderShipped | OrderCancelled

/** 注文イベントのデコード/エンコード用スキーマ。 */
export const OrderEventSchema = Schema.Union(OrderCreated, OrderLineAdded, OrderConfirmed, OrderShipped, OrderCancelled)
