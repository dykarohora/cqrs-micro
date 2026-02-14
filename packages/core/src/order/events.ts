import { Schema } from 'effect'

export class OrderCreated extends Schema.TaggedClass<OrderCreated>()('OrderCreated', {
  orderId: Schema.String,
  customerId: Schema.String,
  orderNumber: Schema.String,
}) {}

export class OrderLineAdded extends Schema.TaggedClass<OrderLineAdded>()('OrderLineAdded', {
  lineId: Schema.String,
  productId: Schema.String,
  productName: Schema.String,
  quantity: Schema.Number,
  unitPrice: Schema.Number,
}) {}

export class OrderConfirmed extends Schema.TaggedClass<OrderConfirmed>()('OrderConfirmed', {
  confirmedAt: Schema.String,
}) {}

export class OrderShipped extends Schema.TaggedClass<OrderShipped>()('OrderShipped', {
  shippedAt: Schema.String,
  trackingNumber: Schema.String,
}) {}

export class OrderCancelled extends Schema.TaggedClass<OrderCancelled>()('OrderCancelled', {
  cancelledAt: Schema.String,
  reason: Schema.String,
}) {}

export type OrderEvent = OrderCreated | OrderLineAdded | OrderConfirmed | OrderShipped | OrderCancelled

export const OrderEventSchema = Schema.Union(OrderCreated, OrderLineAdded, OrderConfirmed, OrderShipped, OrderCancelled)
