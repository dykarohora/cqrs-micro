import { Effect } from 'effect'
import type { DomainEvent } from './domain-event.js'
import { generateId } from './id.js'

/** typed domain event -> DomainEvent エンベロープにラップ */
export const wrapEvents = <E extends { readonly _tag: string }>(
  streamId: string,
  events: readonly E[],
): Effect.Effect<readonly DomainEvent<E>[]> =>
  Effect.all(
    events.map(
      (event): Effect.Effect<DomainEvent<E>> =>
        Effect.map(
          generateId,
          (eventId): DomainEvent<E> => ({
            eventId,
            eventType: event._tag,
            streamId,
            payload: event,
            metadata: {},
            occurredAt: new Date(),
          }),
        ),
    ),
  )

/** DomainEvent.payload からドメインイベントを取り出して evolve に渡すアダプタ */
export const unwrapEnvelopeEvolve =
  <State, Event>(evolve: (state: State, event: Event) => State): ((state: State, event: DomainEvent<Event>) => State) =>
  (state, domainEvent): State =>
    evolve(state, domainEvent.payload)
