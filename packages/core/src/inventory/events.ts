import { Schema } from 'effect'

/** 入庫が確定したことを表すイベント。 */
export class StockReceived extends Schema.TaggedClass<StockReceived>()('StockReceived', {
  warehouseId: Schema.String,
  productId: Schema.String,
  quantity: Schema.Number,
  reference: Schema.String,
}) {}

/** 在庫引当が確定したことを表すイベント。 */
export class StockReserved extends Schema.TaggedClass<StockReserved>()('StockReserved', {
  orderId: Schema.String,
  quantity: Schema.Number,
}) {}

/** 引当解除が確定したことを表すイベント。 */
export class StockReleased extends Schema.TaggedClass<StockReleased>()('StockReleased', {
  orderId: Schema.String,
  quantity: Schema.Number,
  reason: Schema.String,
}) {}

/** 出庫が確定したことを表すイベント。 */
export class StockShipped extends Schema.TaggedClass<StockShipped>()('StockShipped', {
  orderId: Schema.String,
  quantity: Schema.Number,
}) {}

/** 在庫集約で発生しうるイベントの直和型。 */
export type InventoryEvent = StockReceived | StockReserved | StockReleased | StockShipped

/** 在庫イベントのデコード/エンコード用スキーマ。 */
export const InventoryEventSchema = Schema.Union(StockReceived, StockReserved, StockReleased, StockShipped)
