import { Schema } from 'effect'

/** ドメインイベントに付与する付加メタデータ。 */
export const EventMetadata = Schema.Struct({
  userId: Schema.optional(Schema.String),
  correlationId: Schema.optional(Schema.String),
  causationId: Schema.optional(Schema.String),
})

/** ドメインイベントのメタデータ型。 */
export type EventMetadata = typeof EventMetadata.Type

/** ストアに保存される汎用ドメインイベントのスキーマ。 */
export const DomainEvent = Schema.Struct({
  eventId: Schema.String,
  eventType: Schema.String,
  streamId: Schema.String,
  payload: Schema.Unknown,
  metadata: Schema.optional(EventMetadata),
  occurredAt: Schema.DateFromString,
})

/** ストアに保存される汎用ドメインイベント型。 */
export type DomainEvent<Event> = typeof DomainEvent.Type & { readonly payload: Event }
