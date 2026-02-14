import { Schema } from 'effect'

export const EventMetadata = Schema.Struct({
  userId: Schema.optional(Schema.String),
  correlationId: Schema.optional(Schema.String),
  causationId: Schema.optional(Schema.String),
})

export type EventMetadata = typeof EventMetadata.Type

export const DomainEvent = Schema.Struct({
  eventId: Schema.String,
  eventType: Schema.String,
  streamId: Schema.String,
  payload: Schema.Unknown,
  metadata: Schema.optional(EventMetadata),
  occurredAt: Schema.DateFromString,
})

export type DomainEvent = typeof DomainEvent.Type
