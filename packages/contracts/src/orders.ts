import { HttpApiEndpoint, HttpApiGroup } from '@effect/platform'
import { Schema } from 'effect'
import { CommandResult, IfMatchRequired, idParam, NotFoundError } from './common.js'

export const OrderLine = Schema.Struct({
  id: Schema.String,
  order_id: Schema.String,
  product_id: Schema.String,
  product_name: Schema.String,
  quantity: Schema.Number,
  unit_price: Schema.Number,
  line_total: Schema.Number,
})

export const OrderStatus = Schema.Union(
  Schema.Literal('Draft'),
  Schema.Literal('Confirmed'),
  Schema.Literal('Shipped'),
  Schema.Literal('Cancelled'),
)

export const OrderSummary = Schema.Struct({
  id: Schema.String,
  order_number: Schema.String,
  customer_id: Schema.String,
  status: OrderStatus,
  version: Schema.Number,
  created_at: Schema.String,
  updated_at: Schema.String,
  confirmed_at: Schema.NullOr(Schema.String),
  shipped_at: Schema.NullOr(Schema.String),
  tracking_number: Schema.NullOr(Schema.String),
  cancelled_at: Schema.NullOr(Schema.String),
  cancellation_reason: Schema.NullOr(Schema.String),
})

export const OrderDetail = Schema.Struct({
  ...OrderSummary.fields,
  lines: Schema.Array(OrderLine),
})

export const OrderListResponse = Schema.Struct({
  items: Schema.Array(OrderSummary),
  total: Schema.Number,
})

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
  .add(HttpApiEndpoint.post('createOrder', '/').setPayload(CreateOrderBody).addSuccess(CommandResult))
  .add(
    HttpApiEndpoint.post('addOrderLine')`/${idParam}/lines`
      .setHeaders(IfMatchRequired)
      .setPayload(AddLineBody)
      .addSuccess(CommandResult),
  )
  .add(HttpApiEndpoint.post('confirmOrder')`/${idParam}/confirm`.setHeaders(IfMatchRequired).addSuccess(CommandResult))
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
  .add(HttpApiEndpoint.get('getOrder')`/${idParam}`.addSuccess(OrderDetail).addError(NotFoundError, { status: 404 }))
  .add(HttpApiEndpoint.get('listOrders', '/').setUrlParams(OrderListParams).addSuccess(OrderListResponse))
  .prefix('/api/orders')
