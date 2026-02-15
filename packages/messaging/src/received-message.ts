import type { Effect } from 'effect'
import type { EventMetadata } from '@cqrs-micro/core'

export interface ReceivedMessage {
  readonly body: unknown
  readonly eventId: string
  readonly streamId: string
  readonly streamVersion: number
  readonly eventType: string
  readonly occurredAt: Date
  readonly metadata?: EventMetadata
  readonly attempts: number
  readonly receivedAt: Date
  readonly ack: () => Effect.Effect<void, unknown, never>
  readonly nack: () => Effect.Effect<void, unknown, never>
}
