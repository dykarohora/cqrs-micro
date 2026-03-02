import { Effect } from 'effect'
import type { DomainEvent } from './domain-event.js'
import { generateId } from './id.js'

/** 強い型のペイロードを持つ保存イベント型。 */
export type StoredEvent<Event> = DomainEvent & { readonly payload: Event }

/** typed domain event -> DomainEvent エンベロープにラップ */
export const wrapEvents = (
  streamId: string,
  events: readonly { readonly _tag: string }[],
): Effect.Effect<readonly DomainEvent[]> =>
  Effect.all(
    events.map((event: any): Effect.Effect<DomainEvent> =>
      Effect.map(
        generateId,
        (eventId): DomainEvent => ({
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
  (state, domainEvent: any): State =>
    evolve(state, domainEvent.payload)
