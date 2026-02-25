import { HttpApiEndpoint, HttpApiGroup } from '@effect/platform'
import { Schema } from 'effect'
import { CommandResult, IfMatchRequired, idParam } from './common.js'

export const OrderListParams = Schema.Struct({
  status: Schema.optional(Schema.String),
  limit: Schema.optional(Schema.NumberFromString),
  offset: Schema.optional(Schema.NumberFromString),
})

export const CreateOrderBody = Schema.Struct({
  customerId: Schema.String,
  orderNumber: Schema.String,
})

export const AddLineBody = Schema.Struct({
  productId: Schema.String,
  productName: Schema.String,
  quantity: Schema.Number.pipe(Schema.int(), Schema.greaterThan(0)),
  unitPrice: Schema.Number.pipe(Schema.greaterThanOrEqualTo(0)),
})

export const ShipOrderBody = Schema.Struct({
  trackingNumber: Schema.String,
})

export const CancelOrderBody = Schema.Struct({
  reason: Schema.String,
})

export const ordersCommandsGroup = HttpApiGroup.make('ordersCommands')
  .add(
    HttpApiEndpoint.post('createOrder', '/')
      .setPayload(CreateOrderBody)
      .addSuccess(CommandResult),
  )
  .add(
    HttpApiEndpoint.post('addOrderLine')`/${idParam}/lines`
      .setHeaders(IfMatchRequired)
      .setPayload(AddLineBody)
      .addSuccess(CommandResult),
  )
  .add(
    HttpApiEndpoint.post('confirmOrder')`/${idParam}/confirm`
      .setHeaders(IfMatchRequired)
      .addSuccess(CommandResult),
  )
  .add(
    HttpApiEndpoint.post('shipOrder')`/${idParam}/ship`
      .setHeaders(IfMatchRequired)
      .setPayload(ShipOrderBody)
      .addSuccess(CommandResult),
  )
  .add(
    HttpApiEndpoint.post('cancelOrder')`/${idParam}/cancel`
      .setHeaders(IfMatchRequired)
      .setPayload(CancelOrderBody)
      .addSuccess(CommandResult),
  )
  .prefix('/api/orders')

export const ordersQueriesGroup = HttpApiGroup.make('ordersQueries')
  .add(
    HttpApiEndpoint.get('getOrder')`/${idParam}`
      .addSuccess(Schema.Unknown),
  )
  .add(
    HttpApiEndpoint.get('listOrders', '/')
      .setUrlParams(OrderListParams)
      .addSuccess(Schema.Unknown),
  )
  .prefix('/api/orders')
