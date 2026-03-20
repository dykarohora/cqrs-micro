// port
export type { ReceivedMessage } from './received-message.js'
export {
  ProjectionApplier,
  ProjectionApplierError,
  ProjectionOrderError,
} from './projection-applier.js'
export type { ProjectionApplierService } from './projection-applier.js'

// pg adapter
export { PgClientLive } from './pg/client.js'
export { PgProjectionApplierLive } from './pg/pg-projection-applier.js'
export { orderProjector } from './pg/order-projector.js'
export { invoiceProjector } from './pg/invoice-projector.js'
export { inventoryProjector } from './pg/inventory-projector.js'
export { InvalidStreamIdError, parseOrderId, parseInvoiceId, parseInventoryParts } from './pg/stream-id.js'
