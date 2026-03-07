import type { ConcurrencyError, DomainEvent } from '@cqrs-micro/core'
import type { SqlError } from '@effect/sql/SqlError'
import { Context, type Effect } from 'effect'

export interface EventStoreService {
  readonly appendToStream: <E>(
    streamId: string,
    events: readonly DomainEvent<E>[],
    expectedVersion: number,
  ) => Effect.Effect<{ readonly newVersion: number }, ConcurrencyError | SqlError>

  readonly readStream: <E>(streamId: string, fromVersion?: number) => Effect.Effect<readonly DomainEvent<E>[], SqlError>
}

export class EventStore extends Context.Tag('EventStore')<EventStore, EventStoreService>() {}
