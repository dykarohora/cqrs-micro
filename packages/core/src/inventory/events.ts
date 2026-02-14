import { Schema } from 'effect'

export class StockReceived extends Schema.TaggedClass<StockReceived>()('StockReceived', {
  warehouseId: Schema.String,
  productId: Schema.String,
  quantity: Schema.Number,
  reference: Schema.String,
}) {}

export class StockReserved extends Schema.TaggedClass<StockReserved>()('StockReserved', {
  orderId: Schema.String,
  quantity: Schema.Number,
}) {}

export class StockReleased extends Schema.TaggedClass<StockReleased>()('StockReleased', {
  orderId: Schema.String,
  quantity: Schema.Number,
  reason: Schema.String,
}) {}

export class StockShipped extends Schema.TaggedClass<StockShipped>()('StockShipped', {
  orderId: Schema.String,
  quantity: Schema.Number,
}) {}

export type InventoryEvent = StockReceived | StockReserved | StockReleased | StockShipped

export const InventoryEventSchema = Schema.Union(StockReceived, StockReserved, StockReleased, StockShipped)
