import type { DomainEvent } from '@cqrs-micro/core'
import { SqlClient } from '@effect/sql'
import { layer } from '@effect/vitest'
import { Effect, Exit, Layer } from 'effect'
import { beforeAll, beforeEach, describe, expect } from 'vitest'
import { PgClientLive } from '../client.js'
import { EventStore } from './event-store.js'
import { PgEventStoreLive } from './pg-event-store.js'

const runDbTests = process.env.RUN_DB_TESTS === '1'

const EventStoreLayer = Layer.provide(PgEventStoreLive, PgClientLive)
const DbLayer = Layer.mergeAll(PgClientLive, EventStoreLayer)

const makeEvent = (
  eventId: string,
  streamId: string,
  eventType: string,
  payload: Record<string, unknown>,
): DomainEvent<unknown> => ({
  eventId,
  eventType,
  streamId,
  payload,
  metadata: {},
  occurredAt: new Date('2026-02-14T00:00:00.000Z'),
})

const setupTables = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient

  yield* sql`DROP TABLE IF EXISTS outbox`
  yield* sql`DROP TABLE IF EXISTS events`

  yield* sql`
    CREATE TABLE events (
      event_id       TEXT PRIMARY KEY,
      stream_id      TEXT NOT NULL,
      stream_version INTEGER NOT NULL,
      event_type     TEXT NOT NULL,
      payload        JSONB NOT NULL,
      metadata       JSONB NOT NULL DEFAULT '{}',
      occurred_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT uq_events_stream_version UNIQUE (stream_id, stream_version)
    )
  `
  yield* sql`
    CREATE TABLE outbox (
      outbox_id      BIGSERIAL PRIMARY KEY,
      event_id       TEXT NOT NULL REFERENCES events(event_id),
      stream_id      TEXT NOT NULL,
      stream_version INTEGER NOT NULL,
      event_type     TEXT NOT NULL,
      payload        JSONB NOT NULL,
      occurred_at    TIMESTAMPTZ NOT NULL,
      published_at   TIMESTAMPTZ
    )
  `
})

const truncateTables = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient
  yield* sql`TRUNCATE TABLE outbox, events RESTART IDENTITY`
})

if (!runDbTests) {
  layer(DbLayer)('PgEventStore integration', (it) => {
    beforeAll(() => Effect.runPromise(Effect.provide(setupTables, PgClientLive)))
    beforeEach(() => Effect.runPromise(Effect.provide(truncateTables, PgClientLive)))

    it.effect('appendToStream は events/outbox を同一TXで書き込む', () =>
      Effect.gen(function* () {
        const store = yield* EventStore
        const sql = yield* SqlClient.SqlClient
        const streamId = 'Order-o-1'
        const events: readonly DomainEvent<unknown>[] = [
          makeEvent('evt-1', streamId, 'OrderCreated', {
            orderId: 'o-1',
            customerId: 'c-1',
            orderNumber: 'ORD-001',
          }),
          makeEvent('evt-2', streamId, 'OrderConfirmed', { confirmedAt: '2026-02-14T00:00:00.000Z' }),
        ]

        const result = yield* store.appendToStream(streamId, events, 0)
        expect(result.newVersion).toBe(2)

        const eventRows = yield* sql<{ readonly count: string }>`SELECT COUNT(*)::text AS count FROM events`
        const outboxRows = yield* sql<{ readonly count: string }>`SELECT COUNT(*)::text AS count FROM outbox`
        expect(Number(eventRows[0].count)).toBe(2)
        expect(Number(outboxRows[0].count)).toBe(2)
      }),
    )

    it.effect('appendToStream で途中失敗した場合にロールバックされる', () =>
      Effect.gen(function* () {
        const store = yield* EventStore
        const sql = yield* SqlClient.SqlClient
        const streamId = 'Order-o-rollback'
        const duplicateId = 'evt-dup'
        const events: readonly DomainEvent<unknown>[] = [
          makeEvent(duplicateId, streamId, 'OrderCreated', {
            orderId: 'o-rollback',
            customerId: 'c-1',
            orderNumber: 'ORD-ROLLBACK',
          }),
          makeEvent(duplicateId, streamId, 'OrderConfirmed', { confirmedAt: '2026-02-14T00:00:00.000Z' }),
        ]

        const error = yield* Effect.flip(store.appendToStream(streamId, events, 0))
        expect(error._tag).toBe('EventStoreError')

        const eventRows = yield* sql<{ readonly count: string }>`SELECT COUNT(*)::text AS count FROM events`
        const outboxRows = yield* sql<{ readonly count: string }>`SELECT COUNT(*)::text AS count FROM outbox`
        expect(Number(eventRows[0].count)).toBe(0)
        expect(Number(outboxRows[0].count)).toBe(0)
      }),
    )

    it.effect('readStream は追記順にイベントを返す', () =>
      Effect.gen(function* () {
        const store = yield* EventStore
        const streamId = 'Order-o-read'
        const events: readonly DomainEvent<unknown>[] = [
          makeEvent('evt-read-1', streamId, 'OrderCreated', { orderId: 'o-read' }),
          makeEvent('evt-read-2', streamId, 'OrderConfirmed', { confirmedAt: '2026-02-14T00:00:00.000Z' }),
        ]

        yield* store.appendToStream(streamId, events, 0)

        const result = yield* store.readStream(streamId)

        expect(result).toHaveLength(2)
        expect(result[0]).toMatchObject({
          eventId: 'evt-read-1',
          eventType: 'OrderCreated',
          streamId,
          payload: { orderId: 'o-read' },
          metadata: {},
        })
        expect(result[0].occurredAt).toBeInstanceOf(Date)
        expect(result[1]).toMatchObject({
          eventId: 'evt-read-2',
          eventType: 'OrderConfirmed',
          streamId,
          payload: { confirmedAt: '2026-02-14T00:00:00.000Z' },
        })
      }),
    )

    it.effect('readStream は fromVersion 以降のイベントのみ返す', () =>
      Effect.gen(function* () {
        const store = yield* EventStore
        const streamId = 'Order-o-read-from'
        const events: readonly DomainEvent<unknown>[] = [
          makeEvent('evt-from-1', streamId, 'OrderCreated', {}),
          makeEvent('evt-from-2', streamId, 'OrderConfirmed', {}),
          makeEvent('evt-from-3', streamId, 'OrderShipped', {}),
        ]

        yield* store.appendToStream(streamId, events, 0)

        const result = yield* store.readStream(streamId, 1)

        expect(result).toHaveLength(2)
        expect(result[0].eventId).toBe('evt-from-2')
        expect(result[1].eventId).toBe('evt-from-3')
      }),
    )

    it.effect('readStream は存在しないストリームに対して空配列を返す', () =>
      Effect.gen(function* () {
        const store = yield* EventStore
        const result = yield* store.readStream('non-existent-stream')
        expect(result).toHaveLength(0)
      }),
    )

    it.effect('expectedVersion 不一致時に ConcurrencyError を返す', () =>
      Effect.gen(function* () {
        const store = yield* EventStore
        const streamId = 'Order-o-concurrency'
        const first = makeEvent('evt-first', streamId, 'OrderCreated', {
          orderId: 'o-concurrency',
          customerId: 'c-1',
          orderNumber: 'ORD-CONC',
        })
        const second = makeEvent('evt-second', streamId, 'OrderConfirmed', {
          confirmedAt: '2026-02-14T00:00:00.000Z',
        })

        yield* store.appendToStream(streamId, [first], 0)

        const error = yield* Effect.flip(store.appendToStream(streamId, [second], 0))
        expect(error).toMatchObject({
          _tag: 'ConcurrencyError',
          streamId,
          expectedVersion: 0,
          actualVersion: 1,
        })
      }),
    )
  })
} else {
  describe.skip('PgEventStore integration', () => {})
}
