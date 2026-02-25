import { Schema } from 'effect'

/** 在庫数量として許容する正の整数。 */
const PositiveQuantity = Schema.Number.pipe(Schema.int(), Schema.greaterThan(0))

/** 入庫コマンド。 */
export class ReceiveStock extends Schema.TaggedClass<ReceiveStock>()('ReceiveStock', {
  warehouseId: Schema.String,
  productId: Schema.String,
  quantity: PositiveQuantity,
  reference: Schema.String,
}) {}

/** 在庫引当コマンド。 */
export class Reserve extends Schema.TaggedClass<Reserve>()('Reserve', {
  orderId: Schema.String,
  quantity: PositiveQuantity,
}) {}

/** 引当解除コマンド。 */
export class Release extends Schema.TaggedClass<Release>()('Release', {
  orderId: Schema.String,
  quantity: PositiveQuantity,
  reason: Schema.String,
}) {}

/** 出庫コマンド。 */
export class ShipStock extends Schema.TaggedClass<ShipStock>()('ShipStock', {
  orderId: Schema.String,
  quantity: PositiveQuantity,
}) {}

/** 在庫集約が受け付けるコマンドの直和型。 */
export type InventoryCommand = ReceiveStock | Reserve | Release | ShipStock

/** 在庫コマンドのデコード/エンコード用スキーマ。 */
export const InventoryCommandSchema = Schema.Union(ReceiveStock, Reserve, Release, ShipStock)
