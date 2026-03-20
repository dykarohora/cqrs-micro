import type { ConcurrencyError, DomainEvent } from '@cqrs-micro/core'
import { Context, type Effect } from 'effect'
import type { EventStoreError } from './event-store-error.js'

export interface EventStoreService {
  readonly appendToStream: <E>(
    streamId: string,
    events: readonly DomainEvent<E>[],
    expectedVersion: number,
  ) => Effect.Effect<{ readonly newVersion: number }, ConcurrencyError | EventStoreError>

  readonly readStream: <E>(
    streamId: string,
    fromVersion?: number,
  ) => Effect.Effect<readonly DomainEvent<E>[], EventStoreError>
}

export class EventStore extends Context.Tag('EventStore')<EventStore, EventStoreService>() {}
