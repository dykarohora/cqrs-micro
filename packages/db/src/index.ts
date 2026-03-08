// client
export { PgClientLive } from './client.js'
export { SqlClient } from '@effect/sql'

// event store
export { EventStore } from './event-store/event-store.js'
export type { EventStoreService } from './event-store/event-store.js'
export { EventStoreError } from './event-store/event-store-error.js'
export { PgEventStoreLive } from './event-store/pg-event-store.js'

// aggregate repository
export { AggregateRepository, AggregateRepositoryLive } from './aggregate-repository/aggregate-repository.js'
export type { AggregateRepositoryService } from './aggregate-repository/aggregate-repository.js'

// projections
export type { Projector } from './projections/projector.js'
export { orderProjector } from './projections/order-projector.js'
export { invoiceProjector } from './projections/invoice-projector.js'
export { inventoryProjector } from './projections/inventory-projector.js'
export { InvalidStreamIdError, parseOrderId, parseInvoiceId, parseInventoryParts } from './projections/stream-id.js'
