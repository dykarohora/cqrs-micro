import type { ConcurrencyError, DomainEvent } from '@cqrs-micro/core'
import { AggregateNotFoundError } from '@cqrs-micro/core'
import { Context, Effect, Layer } from 'effect'
import type { EventStoreError } from '../event-store/event-store-error.js'
import { EventStore } from '../event-store/event-store.js'

export interface AggregateRepositoryService {
  readonly load: <State, E>(
    streamId: string,
    initialState: State,
    evolve: (state: State, event: DomainEvent<E>) => State,
  ) => Effect.Effect<{ readonly state: State; readonly version: number }, AggregateNotFoundError | EventStoreError>

  readonly save: <E>(
    streamId: string,
    events: readonly DomainEvent<E>[],
    expectedVersion: number,
  ) => Effect.Effect<{ readonly newVersion: number }, ConcurrencyError | EventStoreError>
}

export class AggregateRepository extends Context.Tag('AggregateRepository')<
  AggregateRepository,
  AggregateRepositoryService
>() {}

export const AggregateRepositoryLive: Layer.Layer<AggregateRepository, never, EventStore> = Layer.effect(
  AggregateRepository,
  Effect.gen(function* () {
    const store = yield* EventStore

    return {
      load: <State, E>(streamId: string, initialState: State, evolve: (state: State, event: DomainEvent<E>) => State) =>
        Effect.gen(function* () {
          const events = yield* store.readStream<E>(streamId)
          if (events.length === 0) {
            return yield* Effect.fail(new AggregateNotFoundError({ streamId }))
          }

          const state = events.reduce((s, e) => evolve(s, e), initialState)
          return { state, version: events.length }
        }),

      save: <E>(streamId: string, events: readonly DomainEvent<E>[], expectedVersion: number) =>
        store.appendToStream(streamId, events, expectedVersion),
    }
  }),
)
