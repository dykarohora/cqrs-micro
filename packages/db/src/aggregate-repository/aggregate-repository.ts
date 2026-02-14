import { Context, type Effect } from 'effect'
import type { SqlError } from '@effect/sql/SqlError'
import type { DomainEvent, AggregateNotFoundError, ConcurrencyError } from '@cqrs-micro/core'

export interface AggregateRepositoryService {
  readonly load: <State, Event>(
    streamId: string,
    initialState: State,
    evolve: (state: State, event: Event) => State,
  ) => Effect.Effect<{ readonly state: State; readonly version: number }, AggregateNotFoundError | SqlError>

  readonly save: (
    streamId: string,
    events: readonly DomainEvent[],
    expectedVersion: number,
  ) => Effect.Effect<{ readonly newVersion: number }, ConcurrencyError | SqlError>
}

export class AggregateRepository extends Context.Tag('AggregateRepository')<
  AggregateRepository,
  AggregateRepositoryService
>() {}
