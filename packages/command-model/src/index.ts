// port

export type { AggregateRepositoryService } from './aggregate-repository.js'
export { AggregateRepository, AggregateRepositoryLive } from './aggregate-repository.js'
export type { EventStoreService } from './event-store.js'
export { EventStore } from './event-store.js'
export { EventStoreError } from './event-store-error.js'

// pg adapter
export { PgClientLive } from './pg/client.js'
export { PgEventStoreLive } from './pg/pg-event-store.js'
