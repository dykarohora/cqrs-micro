import type { JsMsg } from '@nats-io/jetstream'
import { Effect } from 'effect'
import { describe, expect, it, vi } from 'vitest'
import { UnsupportedMessageFormatError } from '../unsupported-message-format-error.js'
import { decodeJsMsg, handleMsg } from './consumer.js'
import type { DlqPublisher } from './dlq.js'

const makeMockJsMsg = (data: object, deliveryCount = 1): JsMsg =>
  ({
    data: new TextEncoder().encode(JSON.stringify(data)),
    info: {
      streamSequence: 1,
      deliverySequence: 1,
      deliveryCount,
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
  }) as unknown as JsMsg

const run = <A>(effect: Effect.Effect<A, UnsupportedMessageFormatError>): Promise<A> =>
  Effect.runPromise(effect)

const runFail = <A>(
  effect: Effect.Effect<A, UnsupportedMessageFormatError>,
): Promise<UnsupportedMessageFormatError> => Effect.runPromise(Effect.flip(effect))

describe('decodeJsMsg', () => {
  it('JetStreamEnvelope 形式をデコードできる', async () => {
    const msg = makeMockJsMsg({
      eventId: 'evt-1',
      streamId: 'Order-o-1',
      streamVersion: 1,
      eventType: 'OrderCreated',
      payload: { orderId: 'o-1' },
    })

    const received = await run(decodeJsMsg(msg))
    expect(received.eventId).toBe('evt-1')
    expect(received.streamId).toBe('Order-o-1')
    expect(received.streamVersion).toBe(1)
    expect(received.eventType).toBe('OrderCreated')
    expect(received.body).toEqual({ orderId: 'o-1' })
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
    const msg = makeMockJsMsg({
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
    })

    const received = await run(decodeJsMsg(msg))
    expect(received.eventId).toBe('evt-2')
    expect(received.streamId).toBe('Inventory-w-1-sku-apple')
    expect(received.streamVersion).toBe(2)
    expect(received.eventType).toBe('StockReceived')
    expect(received.body).toEqual({ _tag: 'StockReceived', quantity: 3 })
    expect(received.occurredAt).toEqual(new Date('2026-02-22T12:00:00.000Z'))
  })

  it('occurredAt を Date に変換する', async () => {
    const msg = makeMockJsMsg({
      eventId: 'evt-1',
      streamId: 'Order-o-1',
      streamVersion: 1,
      eventType: 'OrderCreated',
      payload: {},
      occurredAt: '2026-02-15T00:00:00.000Z',
    })

    const received = await run(decodeJsMsg(msg))
    expect(received.occurredAt).toEqual(new Date('2026-02-15T00:00:00.000Z'))
  })

  it('occurredAt 未指定時は現在時刻にフォールバックする', async () => {
    const msg = makeMockJsMsg({
      eventId: 'evt-1',
      streamId: 'Order-o-1',
      streamVersion: 1,
      eventType: 'OrderCreated',
      payload: {},
    })

    const before = new Date()
    const received = await run(decodeJsMsg(msg))
    const after = new Date()

    expect(received.occurredAt.getTime()).toBeGreaterThanOrEqual(before.getTime())
    expect(received.occurredAt.getTime()).toBeLessThanOrEqual(after.getTime())
  })

  it('deliveryCount が attempts にマッピングされる', async () => {
    const msg = makeMockJsMsg(
      { eventId: 'evt-1', streamId: 'Order-o-1', streamVersion: 1, eventType: 'OrderCreated', payload: {} },
      5,
    )

    const received = await run(decodeJsMsg(msg))
    expect(received.attempts).toBe(5)
  })

  it('metadata ありの場合は ReceivedMessage に含まれる', async () => {
    const msg = makeMockJsMsg({
      eventId: 'evt-1',
      streamId: 'Order-o-1',
      streamVersion: 1,
      eventType: 'OrderCreated',
      payload: {},
      metadata: { correlationId: 'corr-1', causationId: 'cause-1' },
    })

    const received = await run(decodeJsMsg(msg))
    expect(received.metadata).toEqual({ correlationId: 'corr-1', causationId: 'cause-1' })
  })

  it('metadata なしの場合は ReceivedMessage に含まれない', async () => {
    const msg = makeMockJsMsg({
      eventId: 'evt-1',
      streamId: 'Order-o-1',
      streamVersion: 1,
      eventType: 'OrderCreated',
      payload: {},
    })

    const received = await run(decodeJsMsg(msg))
    expect(received.metadata).toBeUndefined()
  })

  it('receivedAt は現在時刻が設定される', async () => {
    const msg = makeMockJsMsg({
      eventId: 'evt-1',
      streamId: 'Order-o-1',
      streamVersion: 1,
      eventType: 'OrderCreated',
      payload: {},
    })

    const before = new Date()
    const received = await run(decodeJsMsg(msg))
    const after = new Date()

    expect(received.receivedAt.getTime()).toBeGreaterThanOrEqual(before.getTime())
    expect(received.receivedAt.getTime()).toBeLessThanOrEqual(after.getTime())
  })
})

const makeValidMsg = (deliveryCount = 1) =>
  makeMockJsMsg(
    { eventId: 'evt-1', streamId: 'Order-o-1', streamVersion: 1, eventType: 'OrderCreated', payload: {} },
    deliveryCount,
  )

const makeDlq = (): DlqPublisher['Type'] => ({
  publish: vi.fn(() => Effect.void),
})

describe('handleMsg', () => {
  it('処理成功 → msg.ack() が呼ばれる', async () => {
    const msg = makeValidMsg()
    const processMessage = vi.fn(() => Effect.void)
    const dlq = makeDlq()

    await Effect.runPromise(handleMsg(msg, processMessage, dlq, 10))

    expect(processMessage).toHaveBeenCalledOnce()
    expect(msg.ack).toHaveBeenCalledOnce()
    expect(msg.nak).not.toHaveBeenCalled()
  })

  it('処理失敗 + attempts < maxAttempts → msg.nak() が呼ばれる', async () => {
    const msg = makeValidMsg(3)
    const processMessage = vi.fn(() => Effect.fail(new Error('処理エラー')))
    const dlq = makeDlq()

    await Effect.runPromise(handleMsg(msg, processMessage, dlq, 10))

    expect(msg.nak).toHaveBeenCalledOnce()
    expect(msg.ack).not.toHaveBeenCalled()
    expect(dlq.publish).not.toHaveBeenCalled()
  })

  it('処理失敗 + attempts >= maxAttempts → DLQ publish + msg.ack() が呼ばれる', async () => {
    const msg = makeValidMsg(10)
    const processMessage = vi.fn(() => Effect.fail(new Error('永続的エラー')))
    const dlq = makeDlq()

    await Effect.runPromise(handleMsg(msg, processMessage, dlq, 10))

    expect(dlq.publish).toHaveBeenCalledOnce()
    expect(msg.ack).toHaveBeenCalledOnce()
    expect(msg.nak).not.toHaveBeenCalled()
  })

  it('decodeJsMsg 失敗 → msg.nak() が呼ばれる（warn ログ付き）', async () => {
    const msg = makeMockJsMsg({ unknown: 'format' })
    const processMessage = vi.fn(() => Effect.void)
    const dlq = makeDlq()
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})

    await Effect.runPromise(handleMsg(msg, processMessage, dlq, 10))

    expect(msg.nak).toHaveBeenCalledOnce()
    expect(processMessage).not.toHaveBeenCalled()
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('worker-pull process error'))

    warnSpy.mockRestore()
  })
})
