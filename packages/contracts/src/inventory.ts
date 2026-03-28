import { HttpApiEndpoint, HttpApiGroup } from '@effect/platform'
import { Schema } from 'effect'
import { CommandResult, IfMatchOptional, IfMatchRequired, NotFoundError } from './common.js'

export const InventoryItem = Schema.Struct({
  id: Schema.String,
  warehouse_id: Schema.String,
  product_id: Schema.String,
  quantity_on_hand: Schema.Number,
  quantity_reserved: Schema.Number,
  version: Schema.Number,
  updated_at: Schema.String,
})

export const InventoryItemList = Schema.Struct({
  items: Schema.Array(InventoryItem),
  total: Schema.Number,
})

export const AvailabilityResponse = Schema.Union(InventoryItem, InventoryItemList)

export const LedgerItem = Schema.Struct({
  id: Schema.String,
  warehouse_id: Schema.String,
  product_id: Schema.String,
  event_type: Schema.Union(
    Schema.Literal('StockReceived'),
    Schema.Literal('StockReserved'),
    Schema.Literal('StockReleased'),
    Schema.Literal('StockShipped'),
  ),
  quantity: Schema.Number,
  reference: Schema.String,
  occurred_at: Schema.String,
})

export const LedgerResponse = Schema.Struct({
  items: Schema.Array(LedgerItem),
  total: Schema.Number,
})

export const AvailabilityParams = Schema.Struct({
  warehouseId: Schema.optional(Schema.String),
  productId: Schema.optional(Schema.String),
})

export const LedgerParams = Schema.Struct({
  warehouseId: Schema.optional(Schema.String),
  productId: Schema.optional(Schema.String),
  limit: Schema.optional(Schema.NumberFromString),
  offset: Schema.optional(Schema.NumberFromString),
})

export const ReceiveStockBody = Schema.Struct({
  warehouseId: Schema.String,
  productId: Schema.String,
  quantity: Schema.Number.pipe(Schema.int(), Schema.greaterThan(0)),
  reference: Schema.String,
})

export const ReserveBody = Schema.Struct({
  warehouseId: Schema.String,
  productId: Schema.String,
  orderId: Schema.String,
  quantity: Schema.Number.pipe(Schema.int(), Schema.greaterThan(0)),
})

export const ReleaseBody = Schema.Struct({
  warehouseId: Schema.String,
  productId: Schema.String,
  orderId: Schema.String,
  quantity: Schema.Number.pipe(Schema.int(), Schema.greaterThan(0)),
  reason: Schema.String,
})

export const ShipStockBody = Schema.Struct({
  warehouseId: Schema.String,
  productId: Schema.String,
  orderId: Schema.String,
  quantity: Schema.Number.pipe(Schema.int(), Schema.greaterThan(0)),
})

export const inventoryCommandsGroup = HttpApiGroup.make('inventoryCommands')
  .add(
    HttpApiEndpoint.post('receiveStock', '/receive')
      .setHeaders(IfMatchOptional)
      .setPayload(ReceiveStockBody)
      .addSuccess(CommandResult),
  )
  .add(
    HttpApiEndpoint.post('reserveStock', '/reserve')
      .setHeaders(IfMatchRequired)
      .setPayload(ReserveBody)
      .addSuccess(CommandResult),
  )
  .add(
    HttpApiEndpoint.post('releaseStock', '/release')
      .setHeaders(IfMatchRequired)
      .setPayload(ReleaseBody)
      .addSuccess(CommandResult),
  )
  .add(
    HttpApiEndpoint.post('shipStock', '/ship')
      .setHeaders(IfMatchRequired)
      .setPayload(ShipStockBody)
      .addSuccess(CommandResult),
  )
  .prefix('/api/inventory')

export const inventoryQueriesGroup = HttpApiGroup.make('inventoryQueries')
  .add(
    HttpApiEndpoint.get('listAvailability', '/availability')
      .setUrlParams(AvailabilityParams)
      .addSuccess(AvailabilityResponse)
      .addError(NotFoundError, { status: 404 }),
  )
  .add(HttpApiEndpoint.get('listInventoryLedger', '/ledger').setUrlParams(LedgerParams).addSuccess(LedgerResponse))
  .prefix('/api/inventory')
