import { Context, type Effect } from 'effect'
import type { SqlError } from '@effect/sql/SqlError'
import type { DomainEvent } from '@cqrs-micro/core'
import type { ConcurrencyError } from '@cqrs-micro/core'

export interface EventStoreService {
  readonly appendToStream: (
    streamId: string,
    events: readonly DomainEvent[],
    expectedVersion: number,
  ) => Effect.Effect<{ readonly newVersion: number }, ConcurrencyError | SqlError>

  readonly readStream: (
    streamId: string,
    fromVersion?: number,
  ) => Effect.Effect<readonly DomainEvent[], SqlError>
}

export class EventStore extends Context.Tag('EventStore')<EventStore, EventStoreService>() {}
