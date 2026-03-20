// port
export { EventStore } from './event-store.js'
export type { EventStoreService } from './event-store.js'
export { EventStoreError } from './event-store-error.js'
export { AggregateRepository, AggregateRepositoryLive } from './aggregate-repository.js'
export type { AggregateRepositoryService } from './aggregate-repository.js'

// pg adapter
export { PgClientLive } from './pg/client.js'
export { PgEventStoreLive } from './pg/pg-event-store.js'
