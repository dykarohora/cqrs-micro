import { SqlClient } from '@effect/sql'
import { layer } from '@effect/vitest'
import { Effect, Layer } from 'effect'
import { beforeAll, beforeEach, describe, expect } from 'vitest'
import { ProjectionApplier, ProjectionOrderError } from '../projection-applier.js'
import type { ReceivedMessage } from '../received-message.js'
import { PgClientLive } from './client.js'
import { PgProjectionApplierLive } from './pg-projection-applier.js'
import type { Projector } from './projector.js'

const runDbTests = process.env.RUN_DB_TESTS === '1'

const makeTestProjector = (): Projector => ({
  eventTypes: ['OrderCreated'],
  apply: (event) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient
      yield* sql`
        INSERT INTO projection_results (event_id, stream_id, stream_version)
        VALUES (${event.eventId}, ${event.streamId}, ${1})
      `
    }),
})

const testProjectors = [makeTestProjector()]

const ApplierLayer = PgProjectionApplierLive(testProjectors).pipe(Layer.provide(PgClientLive))
const DbLayer = Layer.mergeAll(PgClientLive, ApplierLayer)

const setupTables = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient

  yield* sql`DROP TABLE IF EXISTS projection_results`
  yield* sql`DROP TABLE IF EXISTS messaging.projection_state`
  yield* sql`DROP TABLE IF EXISTS messaging.processed_events`
  yield* sql`DROP SCHEMA IF EXISTS messaging CASCADE`
  yield* sql`CREATE SCHEMA messaging`

  yield* sql`
    CREATE TABLE messaging.processed_events (
      event_id     TEXT PRIMARY KEY,
      processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `
  yield* sql`
    CREATE TABLE messaging.projection_state (
      stream_id    TEXT PRIMARY KEY,
      last_version INTEGER NOT NULL DEFAULT 0
    )
  `
  yield* sql`
    CREATE TABLE projection_results (
      event_id       TEXT PRIMARY KEY,
      stream_id      TEXT NOT NULL,
      stream_version INTEGER NOT NULL
    )
  `
})

const truncateTables = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient
  yield* sql`TRUNCATE TABLE projection_results, messaging.projection_state, messaging.processed_events`
})

const makeMessage = (overrides?: Partial<ReceivedMessage>): ReceivedMessage => ({
  body: { orderId: 'o-1', customerId: 'c-1', orderNumber: 'ORD-001' },
  eventId: 'evt-1',
  streamId: 'Order-o-1',
  streamVersion: 1,
  eventType: 'OrderCreated',
  occurredAt: new Date('2026-02-14T00:00:00.000Z'),
  attempts: 1,
  receivedAt: new Date('2026-02-14T00:00:01.000Z'),
  ...overrides,
})

if (runDbTests) {
  layer(DbLayer)('PgProjectionApplier integration', (it) => {
    beforeAll(() => Effect.runPromise(Effect.provide(setupTables, PgClientLive)))
    beforeEach(() => Effect.runPromise(Effect.provide(truncateTables, PgClientLive)))

    it.effect('同一イベントの重複配信を冪等に処理する', () =>
      Effect.gen(function* () {
        const applier = yield* ProjectionApplier
        const sql = yield* SqlClient.SqlClient
        const message = makeMessage()

        yield* applier.apply(message)
        yield* applier.apply(message)

        const rows = yield* sql<{ readonly count: string }>`
          SELECT COUNT(*)::text AS count FROM projection_results
        `
        expect(Number(rows[0].count)).toBe(1)
      }),
    )

    it.effect('順序不整合は ProjectionOrderError で失敗する', () =>
      Effect.gen(function* () {
        const applier = yield* ProjectionApplier

        const outOfOrder = makeMessage({ eventId: 'evt-2', streamVersion: 2 })

        const error = yield* Effect.flip(applier.apply(outOfOrder))
        expect(error).toBeInstanceOf(ProjectionOrderError)
        expect(error).toMatchObject({
          streamId: 'Order-o-1',
          expectedVersion: 1,
          actualVersion: 2,
        })
      }),
    )

    it.effect('未知の eventType は ProjectionApplierError で失敗する', () =>
      Effect.gen(function* () {
        const applier = yield* ProjectionApplier
        const message = makeMessage({ eventType: 'UnknownEvent' })

        const error = yield* Effect.flip(applier.apply(message))
        expect(error._tag).toBe('ProjectionApplierError')
      }),
    )
  })
} else {
  describe.skip('PgProjectionApplier integration (RUN_DB_TESTS=1 で有効化)', () => {})
}
