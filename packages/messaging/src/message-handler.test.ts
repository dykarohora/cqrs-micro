import { Effect } from 'effect'
import { describe, expect, it } from 'vitest'
import {
  createProjectorApplier,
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
  ack: () => Effect.void,
  nack: () => Effect.void,
  ...overrides,
})

describe('handleMessage', () => {
  it('成功時は ack する', () => {
    let acked = 0
    let nacked = 0

    const message = makeMessage({
      ack: () => Effect.sync(() => void (acked += 1)),
      nack: () => Effect.sync(() => void (nacked += 1)),
    })

    Effect.runSync(
      handleMessage(
        {
          applier: () => Effect.void,
          dlq: { publish: () => Effect.void },
        },
        message,
      ),
    )

    expect(acked).toBe(1)
    expect(nacked).toBe(0)
  })

  it('失敗かつ attempts 未満なら nack する', () => {
    let acked = 0
    let nacked = 0
    let dlqCount = 0

    const message = makeMessage({
      attempts: 2,
      ack: () => Effect.sync(() => void (acked += 1)),
      nack: () => Effect.sync(() => void (nacked += 1)),
    })

    Effect.runSync(
      handleMessage(
        {
          applier: () => Effect.fail(new Error('projection failed')),
          dlq: { publish: () => Effect.sync(() => void (dlqCount += 1)) },
          maxAttempts: 10,
        },
        message,
      ),
    )

    expect(acked).toBe(0)
    expect(nacked).toBe(1)
    expect(dlqCount).toBe(0)
  })

  it('失敗かつ attempts 到達なら DLQ に送り ack する', () => {
    let acked = 0
    let nacked = 0
    let dlqCount = 0

    const message = makeMessage({
      attempts: 10,
      ack: () => Effect.sync(() => void (acked += 1)),
      nack: () => Effect.sync(() => void (nacked += 1)),
    })

    let payloadError = ''
    Effect.runSync(
      handleMessage(
        {
          applier: () => Effect.fail(new Error('projection failed')),
          dlq: {
            publish: (payload) =>
              Effect.sync(() => {
                dlqCount += 1
                payloadError = payload.error
              }),
          },
          maxAttempts: 10,
        },
        message,
      ),
    )

    expect(acked).toBe(1)
    expect(nacked).toBe(0)
    expect(dlqCount).toBe(1)
    expect(payloadError).toContain('projection failed')
  })
})

describe('projector applier', () => {
  const projectorA = {
    eventTypes: ['OrderCreated'],
    apply: () => Effect.void,
  } as Projector

  const projectorB = {
    eventTypes: ['InvoiceIssued'],
    apply: () => Effect.void,
  } as Projector

  it('eventType から projector を選べる', () => {
    const found = selectProjector([projectorA, projectorB], 'InvoiceIssued')
    expect(found).toBe(projectorB)
  })

  it('該当 projector がなければ UnknownProjectorError', () => {
    const applier = createProjectorApplier({
      projectors: [projectorA],
      applyProjector: () => Effect.void,
    })

    const error = Effect.runSync(
      Effect.flip(
        applier(
          makeMessage({
            eventType: 'StockShipped',
          }),
        ),
      ),
    )

    expect(error).toBeInstanceOf(UnknownProjectorError)
  })
})
