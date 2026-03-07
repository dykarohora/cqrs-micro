import { SqlClient } from '@effect/sql'
import { Effect, Layer } from 'effect'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { DomainEvent } from '@cqrs-micro/core'
import { PgClientLive } from '../client.js'
import { EventStore } from './event-store.js'
import { PgEventStoreLive } from './pg-event-store.js'

const runDbTests = process.env.RUN_DB_TESTS === '1'
const describeDb = runDbTests ? describe : describe.skip

const EventStoreLayer = Layer.provide(PgEventStoreLive, PgClientLive)
const DbLayer = Layer.mergeAll(PgClientLive, EventStoreLayer)

const runWithDb = <A, E>(effect: Effect.Effect<A, E, EventStore | SqlClient.SqlClient>): Promise<A> =>
  Effect.runPromise(Effect.provide(effect, DbLayer))

const runWithClient = <A, E>(effect: Effect.Effect<A, E, SqlClient.SqlClient>): Promise<A> =>
  Effect.runPromise(Effect.provide(effect, PgClientLive))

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

describeDb('PgEventStore integration', () => {
  beforeAll(async (): Promise<void> => {
    await runWithClient(
      Effect.gen(function* () {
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
      }),
    )
  })

  beforeEach(async (): Promise<void> => {
    await runWithClient(
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient
        yield* sql`TRUNCATE TABLE outbox, events RESTART IDENTITY`
      }),
    )
  })

  it('appendToStream は events/outbox を同一TXで書き込む', async (): Promise<void> => {
    const streamId = 'Order-o-1'
    const events: readonly DomainEvent<unknown>[] = [
      makeEvent('evt-1', streamId, 'OrderCreated', {
        orderId: 'o-1',
        customerId: 'c-1',
        orderNumber: 'ORD-001',
      }),
      makeEvent('evt-2', streamId, 'OrderConfirmed', { confirmedAt: '2026-02-14T00:00:00.000Z' }),
    ]

    const result = await runWithDb(
      Effect.gen(function* () {
        const store = yield* EventStore
        return yield* store.appendToStream(streamId, events, 0)
      }),
    )
    expect(result.newVersion).toBe(2)

    const rows = await runWithClient(
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient
        const eventRows = yield* sql<{ readonly count: string }>`SELECT COUNT(*)::text AS count FROM events`
        const outboxRows = yield* sql<{ readonly count: string }>`SELECT COUNT(*)::text AS count FROM outbox`
        return {
          events: Number(eventRows[0].count),
          outbox: Number(outboxRows[0].count),
        }
      }),
    )

    expect(rows.events).toBe(2)
    expect(rows.outbox).toBe(2)
  })

  it('appendToStream で途中失敗した場合にロールバックされる', async (): Promise<void> => {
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

    await expect(
      runWithDb(
        Effect.gen(function* () {
          const store = yield* EventStore
          return yield* store.appendToStream(streamId, events, 0)
        }),
      ),
    ).rejects.toBeTruthy()

    const rows = await runWithClient(
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient
        const eventRows = yield* sql<{ readonly count: string }>`SELECT COUNT(*)::text AS count FROM events`
        const outboxRows = yield* sql<{ readonly count: string }>`SELECT COUNT(*)::text AS count FROM outbox`
        return {
          events: Number(eventRows[0].count),
          outbox: Number(outboxRows[0].count),
        }
      }),
    )

    expect(rows.events).toBe(0)
    expect(rows.outbox).toBe(0)
  })

  it('expectedVersion 不一致時に ConcurrencyError を返す', async (): Promise<void> => {
    const streamId = 'Order-o-concurrency'
    const first = makeEvent('evt-first', streamId, 'OrderCreated', {
      orderId: 'o-concurrency',
      customerId: 'c-1',
      orderNumber: 'ORD-CONC',
    })
    const second = makeEvent('evt-second', streamId, 'OrderConfirmed', {
      confirmedAt: '2026-02-14T00:00:00.000Z',
    })

    await runWithDb(
      Effect.gen(function* () {
        const store = yield* EventStore
        return yield* store.appendToStream(streamId, [first], 0)
      }),
    )

    const error = await runWithDb(
      Effect.flip(
        Effect.gen(function* () {
          const store = yield* EventStore
          return yield* store.appendToStream(streamId, [second], 0)
        }),
      ),
    )

    expect(error).toMatchObject({
      _tag: 'ConcurrencyError',
      streamId,
      expectedVersion: 0,
      actualVersion: 1,
    })
  })
})
