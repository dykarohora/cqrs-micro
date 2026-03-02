import { Effect } from 'effect'
import { describe, expect, it } from 'vitest'
import {
  DEFAULT_MAX_ATTEMPTS,
  handleMessage,
  selectProjector,
  UnknownProjectorError,
} from './message-handler.js'
import type { ReceivedMessage } from './received-message.js'
import type { Projector } from '@cqrs-micro/db'

const makeMessage = (overrides?: Partial<ReceivedMessage>): ReceivedMessage => ({
  body: { orderId: 'o-1' },
  eventId: 'evt-1',
  streamId: 'Order-o-1',
  streamVersion: 1,
  eventType: 'OrderCreated',
  occurredAt: new Date('2026-02-14T00:00:00.000Z'),
  attempts: 1,
  receivedAt: new Date('2026-02-14T00:00:01.000Z'),
  ack: () : any => Effect.void,
  nack: () : any => Effect.void,
  ...overrides,
})

describe('handleMessage', () : any => {
  it('成功時は ack する', () : any => {
    let acked = 0
    let nacked = 0

    const message = makeMessage({
      ack: () : any => Effect.sync(() : any => void (acked += 1)),
      nack: () : any => Effect.sync(() : any => void (nacked += 1)),
    })

    Effect.runSync(
      handleMessage(
        {
          applier: () : any => Effect.void,
          dlq: { publish: () : any => Effect.void },
        },
        message,
      ),
    )

    expect(acked).toBe(1)
    expect(nacked).toBe(0)
  })

  it('失敗かつ attempts 未満なら nack する', () : any => {
    let acked = 0
    let nacked = 0
    let dlqCount = 0

    const message = makeMessage({
      attempts: 2,
      ack: () : any => Effect.sync(() : any => void (acked += 1)),
      nack: () : any => Effect.sync(() : any => void (nacked += 1)),
    })

    Effect.runSync(
      handleMessage(
        {
          applier: () : any => Effect.fail(new Error('projection failed')),
          dlq: { publish: () : any => Effect.sync(() : any => void (dlqCount += 1)) },
          maxAttempts: 10,
        },
        message,
      ),
    )

    expect(acked).toBe(0)
    expect(nacked).toBe(1)
    expect(dlqCount).toBe(0)
  })

  it('失敗かつ attempts 到達なら DLQ に送り ack する', () : any => {
    let acked = 0
    let nacked = 0

    const receivedAt = new Date('2026-02-14T00:00:01.000Z')
    const message = makeMessage({
      attempts: 10,
      receivedAt,
      ack: () : any => Effect.sync(() : any => void (acked += 1)),
      nack: () : any => Effect.sync(() : any => void (nacked += 1)),
    })

    let capturedPayload: import('./dlq.js').DlqPayload | undefined
    Effect.runSync(
      handleMessage(
        {
          applier: () : any => Effect.fail(new Error('projection failed')),
          dlq: {
            publish: (payload: any) : any =>
              Effect.sync(() : any => {
                capturedPayload = payload
              }),
          },
          maxAttempts: 10,
        },
        message,
      ),
    )

    expect(acked).toBe(1)
    expect(nacked).toBe(0)
    expect(capturedPayload).toBeDefined()
    expect(capturedPayload!.error).toContain('projection failed')
    expect(capturedPayload!.event.eventId).toBe('evt-1')
    expect(capturedPayload!.event.streamId).toBe('Order-o-1')
    expect(capturedPayload!.event.streamVersion).toBe(1)
    expect(capturedPayload!.attempts).toBe(10)
    expect(capturedPayload!.receivedAt).toBe(receivedAt.toISOString())
  })

  it('maxAttempts 未指定時はデフォルト値 (10) が使われる', () : any => {
    let nacked = 0
    let dlqCount = 0

    const message = makeMessage({
      attempts: DEFAULT_MAX_ATTEMPTS - 1,
      nack: () : any => Effect.sync(() : any => void (nacked += 1)),
    })

    Effect.runSync(
      handleMessage(
        {
          applier: () : any => Effect.fail(new Error('fail')),
          dlq: { publish: () : any => Effect.sync(() : any => void (dlqCount += 1)) },
        },
        message,
      ),
    )

    expect(nacked).toBe(1)
    expect(dlqCount).toBe(0)
  })

  it('非 Error オブジェクトでも DLQ にエラー文字列が記録される', () : any => {
    const message = makeMessage({
      attempts: 10,
      ack: () : any => Effect.void,
    })

    let capturedError = ''
    Effect.runSync(
      handleMessage(
        {
          applier: () : any => Effect.fail('string error'),
          dlq: {
            publish: (payload: any) : any =>
              Effect.sync(() : any => {
                capturedError = payload.error
              }),
          },
          maxAttempts: 10,
        },
        message,
      ),
    )

    expect(capturedError).toBe('string error')
  })
})

describe('selectProjector', () : any => {
  const projectorA = {
    eventTypes: ['OrderCreated'],
    apply: () : any => Effect.void,
  } as Projector

  const projectorB = {
    eventTypes: ['InvoiceIssued'],
    apply: () : any => Effect.void,
  } as Projector

  it('eventType から projector を選べる', () : any => {
    const found = selectProjector([projectorA, projectorB], 'InvoiceIssued')
    expect(found).toBe(projectorB)
  })

  it('該当 projector がなければ undefined を返す', () : any => {
    const found = selectProjector([projectorA], 'StockShipped')
    expect(found).toBeUndefined()
  })
})
