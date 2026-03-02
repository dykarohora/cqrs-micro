import { Effect } from 'effect'
import { describe, expect, it } from 'vitest'
import { decodePushEnvelope, InvalidPushEnvelopeError, RetryableNackError } from './push-handler.js'

const encode = (value: unknown): string => Buffer.from(JSON.stringify(value), 'utf8').toString('base64')

const makeValidEnvelope = (overrides?: Record<string, unknown>): {
  readonly message: {
    readonly messageId: string
    readonly publishTime: string
    readonly deliveryAttempt: number
    readonly data: string
  }
} => ({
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
      ...overrides,
    }),
  },
})

describe('decodePushEnvelope', () : any => {
  it('Pub/Sub push envelope を ReceivedMessage に変換できる', () : any => {
    const envelope = makeValidEnvelope()

    const message = Effect.runSync(decodePushEnvelope(envelope))
    expect(message.eventId).toBe('evt-1')
    expect(message.streamId).toBe('Order-o-1')
    expect(message.streamVersion).toBe(2)
    expect(message.attempts).toBe(3)
  })

  it('不正フォーマットは InvalidPushEnvelopeError', () : any => {
    const error = Effect.runSync(Effect.flip(decodePushEnvelope({ message: { data: '%%%' } })))
    expect(error._tag).toBe('InvalidPushEnvelopeError')
  })

  it('不正な日時は InvalidPushEnvelopeError', () : any => {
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
    expect(error._tag).toBe('InvalidPushEnvelopeError')
  })

  it('ack() は Effect.void を返す', () : any => {
    const message = Effect.runSync(decodePushEnvelope(makeValidEnvelope()))
    const result = Effect.runSync(message.ack())
    expect(result).toBeUndefined()
  })

  it('nack() は RetryableNackError で失敗する', () : any => {
    const message = Effect.runSync(decodePushEnvelope(makeValidEnvelope()))
    const error = Effect.runSync(Effect.flip(message.nack()))
    expect(error).toBeInstanceOf(RetryableNackError)
    expect((error as RetryableNackError)._tag).toBe('RetryableNackError')
  })

  it('metadata が反映される', () : any => {
    const envelope = makeValidEnvelope({
      metadata: { correlationId: 'corr-1', causationId: 'cause-1' },
    })

    const message = Effect.runSync(decodePushEnvelope(envelope))
    expect(message.metadata).toEqual({ correlationId: 'corr-1', causationId: 'cause-1' })
  })

  it('eventId 未指定時は messageId にフォールバックする', () : any => {
    const envelope = {
      message: {
        messageId: 'msg-fallback',
        publishTime: '2026-02-15T00:00:00.000Z',
        deliveryAttempt: 1,
        data: encode({
          streamId: 'Order-o-1',
          streamVersion: 1,
          eventType: 'OrderCreated',
          payload: { orderId: 'o-1' },
        }),
      },
    }

    const message = Effect.runSync(decodePushEnvelope(envelope))
    expect(message.eventId).toBe('msg-fallback')
  })

  it('deliveryAttempt が attributes 内にある場合も取得できる', () : any => {
    const envelope = {
      message: {
        messageId: 'm-1',
        publishTime: '2026-02-15T00:00:00.000Z',
        attributes: { deliveryAttempt: '7' },
        data: encode({
          eventId: 'evt-1',
          streamId: 'Order-o-1',
          streamVersion: 1,
          eventType: 'OrderCreated',
          payload: { orderId: 'o-1' },
        }),
      },
    }

    const message = Effect.runSync(decodePushEnvelope(envelope))
    expect(message.attempts).toBe(7)
  })

  it('payload undefined のエラー', () : any => {
    const envelope = {
      message: {
        messageId: 'm-1',
        publishTime: '2026-02-15T00:00:00.000Z',
        data: encode({
          eventId: 'evt-1',
          streamId: 'Order-o-1',
          streamVersion: 1,
          eventType: 'OrderCreated',
        }),
      },
    }

    const error = Effect.runSync(Effect.flip(decodePushEnvelope(envelope)))
    expect(error._tag).toBe('InvalidPushEnvelopeError')
    expect(error.reason).toContain('payload')
  })
})
