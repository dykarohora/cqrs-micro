import {
  HttpApi,
  HttpApiBuilder,
  HttpApiEndpoint,
  HttpApiGroup,
  HttpApiSchema,
  OpenApi,
} from '@effect/platform'
import * as Headers from '@effect/platform/Headers'
import * as HttpServerRequest from '@effect/platform/HttpServerRequest'
import * as HttpServerResponse from '@effect/platform/HttpServerResponse'
import * as SqlClient from '@effect/sql/SqlClient'
import {
  Inventory,
  InventoryCommands,
  InventoryEvents,
  Invoice,
  InvoiceCommands,
  InvoiceEvents,
  Order,
  OrderCommands,
  forInventory,
  forInvoice,
  forOrder,
  generateId,
  wrapEvents,
} from '@cqrs-micro/core'
import { EventStore } from '@cqrs-micro/db'
import { Effect, Layer, Schema } from 'effect'
import { executeCreate, executeUpdate, loadOrInit } from './command-handler.js'
import { handleError } from './http/error-handler.js'
import {
  InvalidIfMatchError,
  PreconditionFailedError,
  etagHeader,
  parseIfMatch,
  requireIfMatchHeader,
} from './http/version.js'

const IfMatchRequired = Schema.Struct({
  'if-match': Schema.String,
})

const IfMatchOptional = Schema.Struct({
  'if-match': Schema.optional(Schema.String),
})

const OrderListParams = Schema.Struct({
  status: Schema.optional(Schema.String),
  limit: Schema.optional(Schema.NumberFromString),
  offset: Schema.optional(Schema.NumberFromString),
})

const InvoiceListParams = Schema.Struct({
  status: Schema.optional(Schema.String),
  limit: Schema.optional(Schema.NumberFromString),
  offset: Schema.optional(Schema.NumberFromString),
})

const AvailabilityParams = Schema.Struct({
  warehouseId: Schema.optional(Schema.String),
  productId: Schema.optional(Schema.String),
})

const LedgerParams = Schema.Struct({
  warehouseId: Schema.optional(Schema.String),
  productId: Schema.optional(Schema.String),
  limit: Schema.optional(Schema.NumberFromString),
  offset: Schema.optional(Schema.NumberFromString),
})

const CreateOrderBody = Schema.Struct({
  customerId: Schema.String,
  orderNumber: Schema.String,
})

const AddLineBody = Schema.Struct({
  productId: Schema.String,
  productName: Schema.String,
  quantity: Schema.Number.pipe(Schema.int(), Schema.greaterThan(0)),
  unitPrice: Schema.Number.pipe(Schema.greaterThanOrEqualTo(0)),
})

const ShipOrderBody = Schema.Struct({
  trackingNumber: Schema.String,
})

const CancelOrderBody = Schema.Struct({
  reason: Schema.String,
})

const IssueInvoiceBody = Schema.Struct({
  orderId: Schema.String,
  invoiceNumber: Schema.String,
  lines: Schema.NonEmptyArray(InvoiceEvents.InvoiceLineSchema),
  currency: Schema.String,
  dueDate: Schema.String,
})

const PayInvoiceBody = Schema.Struct({
  amount: Schema.Number.pipe(Schema.greaterThan(0)),
})

const VoidInvoiceBody = Schema.Struct({
  reason: Schema.String,
})

const ReceiveStockBody = Schema.Struct({
  warehouseId: Schema.String,
  productId: Schema.String,
  quantity: Schema.Number.pipe(Schema.int(), Schema.greaterThan(0)),
  reference: Schema.String,
})

const ReserveBody = Schema.Struct({
  warehouseId: Schema.String,
  productId: Schema.String,
  orderId: Schema.String,
  quantity: Schema.Number.pipe(Schema.int(), Schema.greaterThan(0)),
})

const ReleaseBody = Schema.Struct({
  warehouseId: Schema.String,
  productId: Schema.String,
  orderId: Schema.String,
  quantity: Schema.Number.pipe(Schema.int(), Schema.greaterThan(0)),
  reason: Schema.String,
})

const ShipStockBody = Schema.Struct({
  warehouseId: Schema.String,
  productId: Schema.String,
  orderId: Schema.String,
  quantity: Schema.Number.pipe(Schema.int(), Schema.greaterThan(0)),
})

const CommandResult = Schema.Struct({
  streamId: Schema.String,
  version: Schema.Number,
})

const idParam = HttpApiSchema.param('id', Schema.String)

const inventoryDecide = Inventory.decide as (
  command: InventoryCommands.InventoryCommand,
  state: Inventory.InventoryState,
) => Effect.Effect<readonly InventoryEvents.InventoryEvent[], any>

const decodeJsonBody = <A, I, R>(
  request: HttpServerRequest.HttpServerRequest,
  schema: Schema.Schema<A, I, R>,
) => Effect.flatMap(request.json, Schema.decodeUnknown(schema))

const commandResultResponse = (result: { streamId: string; version: number }) =>
  HttpServerResponse.unsafeJson(
    { streamId: result.streamId, version: result.version },
    { status: 201, headers: Headers.fromInput({ etag: etagHeader(result.version) }) },
  )

const jsonResponse = (
  body: unknown,
  status = 200,
  headers?: Headers.Input,
) => HttpServerResponse.unsafeJson(
  body,
  headers ? { status, headers } : { status },
)

const ordersGroup = HttpApiGroup.make('orders')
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

const invoicesGroup = HttpApiGroup.make('invoices')
  .add(
    HttpApiEndpoint.post('issueInvoice', '/')
      .setPayload(IssueInvoiceBody)
      .addSuccess(CommandResult),
  )
  .add(
    HttpApiEndpoint.post('payInvoice')`/${idParam}/pay`
      .setHeaders(IfMatchRequired)
      .setPayload(PayInvoiceBody)
      .addSuccess(CommandResult),
  )
  .add(
    HttpApiEndpoint.post('voidInvoice')`/${idParam}/void`
      .setHeaders(IfMatchRequired)
      .setPayload(VoidInvoiceBody)
      .addSuccess(CommandResult),
  )
  .add(
    HttpApiEndpoint.get('getInvoice')`/${idParam}`
      .addSuccess(Schema.Unknown),
  )
  .add(
    HttpApiEndpoint.get('listInvoices', '/')
      .setUrlParams(InvoiceListParams)
      .addSuccess(Schema.Unknown),
  )
  .prefix('/api/invoices')

const inventoryGroup = HttpApiGroup.make('inventory')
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

export const CqrsApi = HttpApi.make('cqrs-micro').annotateContext(
  OpenApi.annotations({
    title: 'CQRS Micro API',
    version: '1.0.0',
    description: 'CQRS microservice API',
  }),
)
  .add(ordersGroup)
  .add(invoicesGroup)
  .add(inventoryGroup)

const ordersGroupLive = HttpApiBuilder.group(CqrsApi, 'orders', (handlers) =>
  handlers
    .handleRaw('createOrder', ({ request }) =>
      Effect.gen(function* () {
        const body = yield* decodeJsonBody(request, CreateOrderBody)
        const orderId = yield* generateId
        const streamId = forOrder(orderId)
        const command = new OrderCommands.CreateOrder({
          orderId,
          customerId: body.customerId,
          orderNumber: body.orderNumber,
        })
        const result = yield* executeCreate({
          streamId,
          command,
          initialState: Order.initialState,
          decide: Order.decide,
        })
        return commandResultResponse(result)
      }).pipe(Effect.catchAll(handleError)),
    )
    .handleRaw('addOrderLine', ({ request, path, headers }) =>
      Effect.gen(function* () {
        const body = yield* decodeJsonBody(request, AddLineBody)
        const ifMatchVersion = yield* requireIfMatchHeader(headers['if-match'])
        const lineId = yield* generateId
        const streamId = forOrder(path.id)
        const command = new OrderCommands.AddLine({
          lineId,
          productId: body.productId,
          productName: body.productName,
          quantity: body.quantity,
          unitPrice: body.unitPrice,
        })
        const result = yield* executeUpdate({
          streamId,
          ifMatchVersion,
          command,
          initialState: Order.initialState,
          evolve: Order.evolve,
          decide: Order.decide,
        })
        return commandResultResponse(result)
      }).pipe(Effect.catchAll(handleError)),
    )
    .handleRaw('confirmOrder', ({ path, headers }) =>
      Effect.gen(function* () {
        const ifMatchVersion = yield* requireIfMatchHeader(headers['if-match'])
        const streamId = forOrder(path.id)
        const command = new OrderCommands.Confirm({})
        const result = yield* executeUpdate({
          streamId,
          ifMatchVersion,
          command,
          initialState: Order.initialState,
          evolve: Order.evolve,
          decide: Order.decide,
        })
        return commandResultResponse(result)
      }).pipe(Effect.catchAll(handleError)),
    )
    .handleRaw('shipOrder', ({ request, path, headers }) =>
      Effect.gen(function* () {
        const body = yield* decodeJsonBody(request, ShipOrderBody)
        const ifMatchVersion = yield* requireIfMatchHeader(headers['if-match'])
        const streamId = forOrder(path.id)
        const command = new OrderCommands.Ship({ trackingNumber: body.trackingNumber })
        const result = yield* executeUpdate({
          streamId,
          ifMatchVersion,
          command,
          initialState: Order.initialState,
          evolve: Order.evolve,
          decide: Order.decide,
        })
        return commandResultResponse(result)
      }).pipe(Effect.catchAll(handleError)),
    )
    .handleRaw('cancelOrder', ({ request, path, headers }) =>
      Effect.gen(function* () {
        const body = yield* decodeJsonBody(request, CancelOrderBody)
        const ifMatchVersion = yield* requireIfMatchHeader(headers['if-match'])
        const streamId = forOrder(path.id)
        const command = new OrderCommands.Cancel({ reason: body.reason })
        const result = yield* executeUpdate({
          streamId,
          ifMatchVersion,
          command,
          initialState: Order.initialState,
          evolve: Order.evolve,
          decide: Order.decide,
        })
        return commandResultResponse(result)
      }).pipe(Effect.catchAll(handleError)),
    )
    .handleRaw('getOrder', ({ path }) =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient
        const orders = yield* sql`SELECT * FROM orders WHERE id = ${path.id}`
        if (orders.length === 0) {
          return jsonResponse({ error: 'Not Found' }, 404)
        }
        const order = orders[0]
        const lines = yield* sql`SELECT * FROM order_lines WHERE order_id = ${path.id} ORDER BY id`
        const version = order.version as number
        return jsonResponse(
          { ...order, lines },
          200,
          Headers.fromInput({ etag: etagHeader(version) }),
        )
      }).pipe(Effect.catchAll(handleError)),
    )
    .handleRaw('listOrders', ({ urlParams }) =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient
        const status = urlParams.status
        const limit = urlParams.limit ?? 20
        const offset = urlParams.offset ?? 0

        const items = status
          ? yield* sql`SELECT * FROM orders WHERE status = ${status} ORDER BY created_at DESC LIMIT ${limit} OFFSET ${offset}`
          : yield* sql`SELECT * FROM orders ORDER BY created_at DESC LIMIT ${limit} OFFSET ${offset}`

        const countResult = status
          ? yield* sql`SELECT count(*)::int as total FROM orders WHERE status = ${status}`
          : yield* sql`SELECT count(*)::int as total FROM orders`

        const total = countResult[0]?.total ?? 0
        return jsonResponse({ items, total }, 200)
      }).pipe(Effect.catchAll(handleError)),
    ),
)

const invoicesGroupLive = HttpApiBuilder.group(CqrsApi, 'invoices', (handlers) =>
  handlers
    .handleRaw('issueInvoice', ({ request }) =>
      Effect.gen(function* () {
        const body = yield* decodeJsonBody(request, IssueInvoiceBody)
        const invoiceId = yield* generateId
        const streamId = forInvoice(invoiceId)
        const command = new InvoiceCommands.Issue({
          invoiceId,
          orderId: body.orderId,
          invoiceNumber: body.invoiceNumber,
          lines: body.lines,
          currency: body.currency,
          dueDate: body.dueDate,
        })
        const result = yield* executeCreate({
          streamId,
          command,
          initialState: Invoice.initialState,
          decide: Invoice.decide,
        })
        return commandResultResponse(result)
      }).pipe(Effect.catchAll(handleError)),
    )
    .handleRaw('payInvoice', ({ request, path, headers }) =>
      Effect.gen(function* () {
        const body = yield* decodeJsonBody(request, PayInvoiceBody)
        const ifMatchVersion = yield* requireIfMatchHeader(headers['if-match'])
        const streamId = forInvoice(path.id)
        const command = new InvoiceCommands.Pay({ amount: body.amount })
        const result = yield* executeUpdate({
          streamId,
          ifMatchVersion,
          command,
          initialState: Invoice.initialState,
          evolve: Invoice.evolve,
          decide: Invoice.decide,
        })
        return commandResultResponse(result)
      }).pipe(Effect.catchAll(handleError)),
    )
    .handleRaw('voidInvoice', ({ request, path, headers }) =>
      Effect.gen(function* () {
        const body = yield* decodeJsonBody(request, VoidInvoiceBody)
        const ifMatchVersion = yield* requireIfMatchHeader(headers['if-match'])
        const streamId = forInvoice(path.id)
        const command = new InvoiceCommands.Void({ reason: body.reason })
        const result = yield* executeUpdate({
          streamId,
          ifMatchVersion,
          command,
          initialState: Invoice.initialState,
          evolve: Invoice.evolve,
          decide: Invoice.decide,
        })
        return commandResultResponse(result)
      }).pipe(Effect.catchAll(handleError)),
    )
    .handleRaw('getInvoice', ({ path }) =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient
        const invoices = yield* sql`SELECT * FROM invoices WHERE id = ${path.id}`
        if (invoices.length === 0) {
          return jsonResponse({ error: 'Not Found' }, 404)
        }
        const invoice = invoices[0]
        const lines = yield* sql`SELECT * FROM invoice_lines WHERE invoice_id = ${path.id} ORDER BY id`
        const version = invoice.version as number
        return jsonResponse(
          { ...invoice, lines },
          200,
          Headers.fromInput({ etag: etagHeader(version) }),
        )
      }).pipe(Effect.catchAll(handleError)),
    )
    .handleRaw('listInvoices', ({ urlParams }) =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient
        const status = urlParams.status
        const limit = urlParams.limit ?? 20
        const offset = urlParams.offset ?? 0

        const items = status
          ? yield* sql`SELECT * FROM invoices WHERE status = ${status} ORDER BY created_at DESC LIMIT ${limit} OFFSET ${offset}`
          : yield* sql`SELECT * FROM invoices ORDER BY created_at DESC LIMIT ${limit} OFFSET ${offset}`

        const countResult = status
          ? yield* sql`SELECT count(*)::int as total FROM invoices WHERE status = ${status}`
          : yield* sql`SELECT count(*)::int as total FROM invoices`

        const total = countResult[0]?.total ?? 0
        return jsonResponse({ items, total }, 200)
      }).pipe(Effect.catchAll(handleError)),
    ),
)

const inventoryGroupLive = HttpApiBuilder.group(CqrsApi, 'inventory', (handlers) =>
  handlers
    .handleRaw('receiveStock', ({ request, headers }) =>
      Effect.gen(function* () {
        const body = yield* decodeJsonBody(request, ReceiveStockBody)
        const streamId = forInventory(body.warehouseId, body.productId)
        const command = new InventoryCommands.ReceiveStock({
          warehouseId: body.warehouseId,
          productId: body.productId,
          quantity: body.quantity,
          reference: body.reference,
        })

        const { state, version: currentVersion } = yield* loadOrInit(
          streamId,
          Inventory.initialState,
          Inventory.evolve,
        )

        const ifMatchHeader = headers['if-match']
        const ifMatchVersion = parseIfMatch(ifMatchHeader)
        if (ifMatchHeader !== undefined && ifMatchVersion === undefined) {
          return yield* Effect.fail(new InvalidIfMatchError())
        }

        if (ifMatchVersion !== undefined && ifMatchVersion !== currentVersion) {
          return yield* Effect.fail(
            new PreconditionFailedError({ expected: ifMatchVersion, actual: currentVersion }),
          )
        }

        const events = yield* inventoryDecide(command, state)
        const wrapped = yield* wrapEvents(streamId, events)
        const store = yield* EventStore
        const { newVersion } = yield* store.appendToStream(streamId, wrapped, currentVersion)

        return commandResultResponse({ streamId, version: newVersion })
      }).pipe(Effect.catchAll(handleError)),
    )
    .handleRaw('reserveStock', ({ request, headers }) =>
      Effect.gen(function* () {
        const body = yield* decodeJsonBody(request, ReserveBody)
        const ifMatchVersion = yield* requireIfMatchHeader(headers['if-match'])
        const streamId = forInventory(body.warehouseId, body.productId)
        const command = new InventoryCommands.Reserve({
          orderId: body.orderId,
          quantity: body.quantity,
        })
        const result = yield* executeUpdate({
          streamId,
          ifMatchVersion,
          command,
          initialState: Inventory.initialState,
          evolve: Inventory.evolve,
          decide: inventoryDecide,
        })
        return commandResultResponse(result)
      }).pipe(Effect.catchAll(handleError)),
    )
    .handleRaw('releaseStock', ({ request, headers }) =>
      Effect.gen(function* () {
        const body = yield* decodeJsonBody(request, ReleaseBody)
        const ifMatchVersion = yield* requireIfMatchHeader(headers['if-match'])
        const streamId = forInventory(body.warehouseId, body.productId)
        const command = new InventoryCommands.Release({
          orderId: body.orderId,
          quantity: body.quantity,
          reason: body.reason,
        })
        const result = yield* executeUpdate({
          streamId,
          ifMatchVersion,
          command,
          initialState: Inventory.initialState,
          evolve: Inventory.evolve,
          decide: inventoryDecide,
        })
        return commandResultResponse(result)
      }).pipe(Effect.catchAll(handleError)),
    )
    .handleRaw('shipStock', ({ request, headers }) =>
      Effect.gen(function* () {
        const body = yield* decodeJsonBody(request, ShipStockBody)
        const ifMatchVersion = yield* requireIfMatchHeader(headers['if-match'])
        const streamId = forInventory(body.warehouseId, body.productId)
        const command = new InventoryCommands.ShipStock({
          orderId: body.orderId,
          quantity: body.quantity,
        })
        const result = yield* executeUpdate({
          streamId,
          ifMatchVersion,
          command,
          initialState: Inventory.initialState,
          evolve: Inventory.evolve,
          decide: inventoryDecide,
        })
        return commandResultResponse(result)
      }).pipe(Effect.catchAll(handleError)),
    )
    .handleRaw('listAvailability', ({ urlParams }) =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient
        const warehouseId = urlParams.warehouseId
        const productId = urlParams.productId

        if (warehouseId && productId) {
          const items = yield* sql`
            SELECT * FROM inventory_items
            WHERE warehouse_id = ${warehouseId} AND product_id = ${productId}
          `
          if (items.length === 0) {
            return jsonResponse({ error: 'Not Found' }, 404)
          }
          const item = items[0]
          const version = item.version as number
          return jsonResponse(
            item,
            200,
            Headers.fromInput({ etag: etagHeader(version) }),
          )
        }

        const items = warehouseId
          ? yield* sql`SELECT * FROM inventory_items WHERE warehouse_id = ${warehouseId} ORDER BY product_id`
          : productId
            ? yield* sql`SELECT * FROM inventory_items WHERE product_id = ${productId} ORDER BY warehouse_id`
            : yield* sql`SELECT * FROM inventory_items ORDER BY warehouse_id, product_id`

        return jsonResponse({ items, total: items.length }, 200)
      }).pipe(Effect.catchAll(handleError)),
    )
    .handleRaw('listInventoryLedger', ({ urlParams }) =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient
        const warehouseId = urlParams.warehouseId
        const productId = urlParams.productId
        const limit = urlParams.limit ?? 20
        const offset = urlParams.offset ?? 0

        const items =
          warehouseId && productId
            ? yield* sql`
                SELECT * FROM inventory_ledger
                WHERE warehouse_id = ${warehouseId} AND product_id = ${productId}
                ORDER BY occurred_at DESC LIMIT ${limit} OFFSET ${offset}
              `
            : warehouseId
              ? yield* sql`
                  SELECT * FROM inventory_ledger
                  WHERE warehouse_id = ${warehouseId}
                  ORDER BY occurred_at DESC LIMIT ${limit} OFFSET ${offset}
                `
              : yield* sql`
                  SELECT * FROM inventory_ledger
                  ORDER BY occurred_at DESC LIMIT ${limit} OFFSET ${offset}
                `

        const countResult =
          warehouseId && productId
            ? yield* sql`SELECT count(*)::int as total FROM inventory_ledger WHERE warehouse_id = ${warehouseId} AND product_id = ${productId}`
            : warehouseId
              ? yield* sql`SELECT count(*)::int as total FROM inventory_ledger WHERE warehouse_id = ${warehouseId}`
              : yield* sql`SELECT count(*)::int as total FROM inventory_ledger`

        const total = countResult[0]?.total ?? 0
        return jsonResponse({ items, total }, 200)
      }).pipe(Effect.catchAll(handleError)),
    ),
)

export const CqrsApiLive = HttpApiBuilder.api(CqrsApi).pipe(
  Layer.provide(ordersGroupLive),
  Layer.provide(invoicesGroupLive),
  Layer.provide(inventoryGroupLive),
)
