import { Effect, Layer } from 'effect'
import { AggregateNotFoundError } from '@cqrs-micro/core'
import type { DomainEvent } from '@cqrs-micro/core'
import { AggregateRepository } from './aggregate-repository.js'
import { EventStore } from '../event-store/event-store.js'

export const PgAggregateRepositoryLive: Layer.Layer<AggregateRepository, never, EventStore> = Layer.effect(
  AggregateRepository,
  Effect.gen(function* () {
    const store = yield* EventStore

    return {
      load: <State, Event>(
        streamId: string,
        initialState: State,
        evolve: (state: State, event: Event) => State,
      ): any =>
        Effect.gen(function* () {
          const events = yield* store.readStream(streamId)
          if (events.length === 0) {
            return yield* Effect.fail(new AggregateNotFoundError({ streamId }))
          }
          const state = events.reduce((s, e: any) : any => evolve(s, e as unknown as Event), initialState)
          return { state, version: events.length }
        }),

      save: (streamId: string, events: readonly DomainEvent[], expectedVersion: number): any =>
        store.appendToStream(streamId, events, expectedVersion),
    }
  }),
)
