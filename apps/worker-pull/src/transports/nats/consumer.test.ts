import type { JsMsg } from '@nats-io/jetstream'
import { Effect } from 'effect'
import { describe, expect, it, vi } from 'vitest'
import { UnsupportedMessageFormatError } from '../unsupported-message-format-error.js'
import { decodeJsMsg, toReceivedMessage, type JetStreamEnvelope } from './consumer.js'

const makeEnvelope = (overrides?: Partial<JetStreamEnvelope>): JetStreamEnvelope => ({
  eventId: 'evt-1',
  streamId: 'Order-o-1',
  streamVersion: 1,
  eventType: 'OrderCreated',
  payload: { orderId: 'o-1' },
  ...overrides,
})

const makeMockJsMsg = (envelope: object, overrides = {}): JsMsg =>
  ({
    data: new TextEncoder().encode(JSON.stringify(envelope)),
    info: {
      streamSequence: 1,
      deliverySequence: 1,
      deliveryCount: 1,
      timestampNanos: 0,
      pending: 0,
      redeliveryCount: 0,
      redelivered: false,
      stream: 'CQRS_EVENTS',
      consumer: 'cqrs-worker-pull',
      domain: '',
    },
    ack: vi.fn(),
    nak: vi.fn(),
    term: vi.fn(),
    working: vi.fn(),
    ...overrides,
  }) as unknown as JsMsg

const run = <A>(effect: Effect.Effect<A, UnsupportedMessageFormatError>): Promise<A> =>
  Effect.runPromise(effect)

const runFail = <A>(effect: Effect.Effect<A, UnsupportedMessageFormatError>): Promise<UnsupportedMessageFormatError> =>
  Effect.runPromise(Effect.flip(effect))

describe('decodeJsMsg', () => {
  it('JsMsg の data を JetStreamEnvelope にデコードできる', async () => {
    const envelope = makeEnvelope()
    const msg = makeMockJsMsg(envelope)

    const decoded = await run(decodeJsMsg(msg))
    expect(decoded.eventId).toBe('evt-1')
    expect(decoded.streamId).toBe('Order-o-1')
    expect(decoded.streamVersion).toBe(1)
    expect(decoded.eventType).toBe('OrderCreated')
    expect(decoded.payload).toEqual({ orderId: 'o-1' })
  })

  it('不正な JSON は UnsupportedMessageFormatError になる', async () => {
    const msg = {
      data: new TextEncoder().encode('not-json'),
      info: { deliveryCount: 1 },
    } as unknown as JsMsg

    const error = await runFail(decodeJsMsg(msg))
    expect(error).toBeInstanceOf(UnsupportedMessageFormatError)
    expect(error.reason).toMatch(/JSON parse failed/)
  })

  it('サポート外の形式は UnsupportedMessageFormatError になる', async () => {
    const msg = makeMockJsMsg({ unknown: 'format' })

    const error = await runFail(decodeJsMsg(msg))
    expect(error).toBeInstanceOf(UnsupportedMessageFormatError)
  })

  it('Debezium の schema/payload 形式をデコードできる', async () => {
    const debeziumMsg = {
      schema: { type: 'struct' },
      payload: {
        outbox_id: 1,
        event_id: 'evt-2',
        stream_id: 'Inventory-w-1-sku-apple',
        stream_version: 2,
        event_type: 'StockReceived',
        payload: '{"_tag":"StockReceived","quantity":3}',
        occurred_at: '2026-02-22T12:00:00.000Z',
        published_at: null,
      },
    }
    const msg = makeMockJsMsg(debeziumMsg)

    const decoded = await run(decodeJsMsg(msg))
    expect(decoded.eventId).toBe('evt-2')
    expect(decoded.streamId).toBe('Inventory-w-1-sku-apple')
    expect(decoded.streamVersion).toBe(2)
    expect(decoded.eventType).toBe('StockReceived')
    expect(decoded.payload).toEqual({ _tag: 'StockReceived', quantity: 3 })
    expect(decoded.occurredAt).toBe('2026-02-22T12:00:00.000Z')
  })
})

describe('toReceivedMessage', () => {
  it('正常な JsMsg を ReceivedMessage に変換できる', async () => {
    const envelope = makeEnvelope({ occurredAt: '2026-02-15T00:00:00.000Z' })
    const msg = makeMockJsMsg(envelope)

    const received = await run(toReceivedMessage(msg))
    expect(received.eventId).toBe('evt-1')
    expect(received.streamId).toBe('Order-o-1')
    expect(received.streamVersion).toBe(1)
    expect(received.eventType).toBe('OrderCreated')
    expect(received.body).toEqual({ orderId: 'o-1' })
    expect(received.occurredAt).toEqual(new Date('2026-02-15T00:00:00.000Z'))
  })

  it('deliveryCount が attempts にマッピングされる', async () => {
    const envelope = makeEnvelope()
    const msg = makeMockJsMsg(envelope, {
      info: { deliveryCount: 5, streamSequence: 1, deliverySequence: 1 },
    })

    const received = await run(toReceivedMessage(msg))
    expect(received.attempts).toBe(5)
  })

  it('metadata ありの場合は ReceivedMessage に含まれる', async () => {
    const envelope = makeEnvelope({
      metadata: { correlationId: 'corr-1', causationId: 'cause-1' },
    })
    const msg = makeMockJsMsg(envelope)

    const received = await run(toReceivedMessage(msg))
    expect(received.metadata).toEqual({ correlationId: 'corr-1', causationId: 'cause-1' })
  })

  it('metadata なしの場合は ReceivedMessage に含まれない', async () => {
    const envelope = makeEnvelope()
    const msg = makeMockJsMsg(envelope)

    const received = await run(toReceivedMessage(msg))
    expect(received.metadata).toBeUndefined()
  })

  it('occurredAt 未指定時は現在時刻にフォールバックする', async () => {
    const envelope = makeEnvelope()
    const msg = makeMockJsMsg(envelope)

    const before = new Date()
    const received = await run(toReceivedMessage(msg))
    const after = new Date()

    expect(received.occurredAt.getTime()).toBeGreaterThanOrEqual(before.getTime())
    expect(received.occurredAt.getTime()).toBeLessThanOrEqual(after.getTime())
  })

  it('receivedAt は現在時刻が設定される', async () => {
    const envelope = makeEnvelope()
    const msg = makeMockJsMsg(envelope)

    const before = new Date()
    const received = await run(toReceivedMessage(msg))
    const after = new Date()

    expect(received.receivedAt.getTime()).toBeGreaterThanOrEqual(before.getTime())
    expect(received.receivedAt.getTime()).toBeLessThanOrEqual(after.getTime())
  })
})
