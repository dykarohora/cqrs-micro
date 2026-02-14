import { Schema } from 'effect'

const PositiveQuantity = Schema.Number.pipe(Schema.int(), Schema.greaterThan(0))

export class ReceiveStock extends Schema.TaggedClass<ReceiveStock>()('ReceiveStock', {
  warehouseId: Schema.String,
  productId: Schema.String,
  quantity: PositiveQuantity,
  reference: Schema.String,
}) {}

export class Reserve extends Schema.TaggedClass<Reserve>()('Reserve', {
  orderId: Schema.String,
  quantity: PositiveQuantity,
}) {}

export class Release extends Schema.TaggedClass<Release>()('Release', {
  orderId: Schema.String,
  quantity: PositiveQuantity,
  reason: Schema.String,
}) {}

export class ShipStock extends Schema.TaggedClass<ShipStock>()('ShipStock', {
  orderId: Schema.String,
  quantity: PositiveQuantity,
}) {}

export type InventoryCommand = ReceiveStock | Reserve | Release | ShipStock

export const InventoryCommandSchema = Schema.Union(ReceiveStock, Reserve, Release, ShipStock)
