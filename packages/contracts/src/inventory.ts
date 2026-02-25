import { HttpApiEndpoint, HttpApiGroup } from '@effect/platform'
import { Schema } from 'effect'
import { CommandResult, IfMatchOptional, IfMatchRequired } from './common.js'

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
      .addSuccess(Schema.Unknown),
  )
  .add(
    HttpApiEndpoint.get('listInventoryLedger', '/ledger')
      .setUrlParams(LedgerParams)
      .addSuccess(Schema.Unknown),
  )
  .prefix('/api/inventory')
