import { Data, Effect } from 'effect'
import type { EventMetadata } from '@cqrs-micro/core'
import type { ReceivedMessage } from '@cqrs-micro/messaging'

export class InvalidPushEnvelopeError extends Data.TaggedError('InvalidPushEnvelopeError')<{
  readonly reason: string
}> {
  get message(): string {
    return this.reason
  }
}

export class RetryableNackError extends Data.TaggedError('RetryableNackError')<{}> {}

const asRecord = (value: unknown): Record<string, unknown> | undefined =>
  typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : undefined

const asString = (value: unknown): string | undefined =>
  typeof value === 'string' && value.length > 0 ? value : undefined

const asNumber = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined

const parseAttempts = (message: Record<string, unknown>): number => {
  const direct = asNumber(message.deliveryAttempt)
  if (direct !== undefined && direct > 0) return Math.floor(direct)
  const attrs = asRecord(message.attributes)
  const fromAttr = attrs ? Number(asString(attrs.deliveryAttempt)) : Number.NaN
  return Number.isFinite(fromAttr) && fromAttr > 0 ? Math.floor(fromAttr) : 1
}

export const decodePushEnvelope = (input: unknown): Effect.Effect<ReceivedMessage, InvalidPushEnvelopeError> =>
  Effect.gen(function* () {
    const envelope = asRecord(input)
    if (!envelope) {
      return yield* Effect.fail(new InvalidPushEnvelopeError({ reason: 'Envelope must be an object' }))
    }

    const message = asRecord(envelope.message)
    if (!message) {
      return yield* Effect.fail(new InvalidPushEnvelopeError({ reason: 'Missing envelope.message' }))
    }

    const data = asString(message.data)
    if (!data) {
      return yield* Effect.fail(new InvalidPushEnvelopeError({ reason: 'Missing envelope.message.data' }))
    }

    const decoded = Buffer.from(data, 'base64').toString('utf8')
    let event: Record<string, unknown>
    try {
      event = JSON.parse(decoded) as Record<string, unknown>
    } catch {
      return yield* Effect.fail(new InvalidPushEnvelopeError({ reason: 'message.data must be base64-encoded JSON' }))
    }

    const eventId = asString(event.eventId) ?? asString(message.messageId)
    const streamId = asString(event.streamId)
    const eventType = asString(event.eventType)
    const streamVersion = asNumber(event.streamVersion)
    const payload = event.payload

    if (!eventId || !streamId || !eventType || streamVersion === undefined || payload === undefined) {
      return yield* Effect.fail(
        new InvalidPushEnvelopeError({ reason: 'eventId, streamId, streamVersion, eventType, payload are required' }),
      )
    }

    const occurredAtRaw = asString(event.occurredAt) ?? asString(message.publishTime)
    const occurredAt = occurredAtRaw ? new Date(occurredAtRaw) : new Date()
    if (Number.isNaN(occurredAt.getTime())) {
      return yield* Effect.fail(new InvalidPushEnvelopeError({ reason: 'occurredAt/publishTime is invalid date' }))
    }
    const metadata = asRecord(event.metadata) as EventMetadata | undefined

    return {
      body: payload,
      eventId,
      streamId,
      streamVersion,
      eventType,
      occurredAt,
      attempts: parseAttempts(message),
      receivedAt: new Date(),
      ack: (): Effect.Effect<void> => Effect.void,
      nack: (): Effect.Effect<never, RetryableNackError> => Effect.fail(new RetryableNackError()),
      ...(metadata ? { metadata } : {}),
    }
  })
