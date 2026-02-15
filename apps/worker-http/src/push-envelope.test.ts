import { Effect } from 'effect'
import { describe, expect, it } from 'vitest'
import { decodePushEnvelope, InvalidPushEnvelopeError } from './push-envelope.js'

const encode = (value: unknown) => Buffer.from(JSON.stringify(value), 'utf8').toString('base64')

describe('decodePushEnvelope', () => {
  it('Pub/Sub push envelope を ReceivedMessage に変換できる', () => {
    const envelope = {
      message: {
        messageId: 'm-1',
        publishTime: '2026-02-15T00:00:00.000Z',
        deliveryAttempt: 3,
        data: encode({
          eventId: 'evt-1',
          streamId: 'Order-o-1',
          streamVersion: 2,
          eventType: 'OrderConfirmed',
          payload: { confirmedAt: '2026-02-15T00:00:00.000Z' },
        }),
      },
    }

    const message = Effect.runSync(decodePushEnvelope(envelope))
    expect(message.eventId).toBe('evt-1')
    expect(message.streamId).toBe('Order-o-1')
    expect(message.streamVersion).toBe(2)
    expect(message.attempts).toBe(3)
  })

  it('不正フォーマットは InvalidPushEnvelopeError', () => {
    const error = Effect.runSync(Effect.flip(decodePushEnvelope({ message: { data: '%%%'} })))
    expect(error).toBeInstanceOf(InvalidPushEnvelopeError)
  })

  it('不正な日時は InvalidPushEnvelopeError', () => {
    const envelope = {
      message: {
        messageId: 'm-1',
        publishTime: 'not-a-date',
        data: encode({
          eventId: 'evt-1',
          streamId: 'Order-o-1',
          streamVersion: 2,
          eventType: 'OrderConfirmed',
          occurredAt: 'also-not-a-date',
          payload: { confirmedAt: '2026-02-15T00:00:00.000Z' },
        }),
      },
    }
    const error = Effect.runSync(Effect.flip(decodePushEnvelope(envelope)))
    expect(error).toBeInstanceOf(InvalidPushEnvelopeError)
  })
})
