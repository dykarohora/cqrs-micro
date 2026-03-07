import { Effect } from 'effect'
import type { DomainEvent } from './domain-event.js'
import { generateId } from './id.js'

/** 強い型のペイロードを持つ保存イベント型。 */
export type StoredEvent<Event> = DomainEvent & { readonly payload: Event }

/** typed domain event -> DomainEvent エンベロープにラップ */
export const wrapEvents = <E extends { readonly _tag: string }>(
  streamId: string,
  events: readonly E[],
): Effect.Effect<readonly StoredEvent<E>[]> =>
  Effect.all(
    events.map((event): Effect.Effect<StoredEvent<E>> =>
      Effect.map(
        generateId,
        (eventId): StoredEvent<E> => ({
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
  <State, Event>(evolve: (state: State, event: Event) => State): ((state: State, event: StoredEvent<Event>) => State) =>
  (state, domainEvent): State =>
    evolve(state, domainEvent.payload)
