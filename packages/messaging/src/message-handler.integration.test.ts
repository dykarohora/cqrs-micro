import { SqlClient } from '@effect/sql'
import type { Projector } from '@cqrs-micro/db'
import { PgClientLive } from '@cqrs-micro/db'
import { Effect } from 'effect'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { DomainEvent } from '@cqrs-micro/core'
import { createSqlProjectionApplier, ProjectionOrderError } from './message-handler.js'
import type { ReceivedMessage } from './received-message.js'

const runDbTests = process.env.RUN_DB_TESTS === '1'
const describeDb = runDbTests ? describe : describe.skip

const runWithClient = <A, E>(effect: Effect.Effect<A, E, SqlClient.SqlClient>): Promise<A> =>
  Effect.runPromise(Effect.provide(effect, PgClientLive))

const makeProjector = (): Projector => ({
  eventTypes: ['OrderCreated'],
  apply: (event: DomainEvent<unknown>) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient
      yield* sql`
        INSERT INTO projection_results (event_id, stream_id, stream_version)
        VALUES (${event.eventId}, ${event.streamId}, ${1})
      `
    }),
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

describeDb('message-handler integration', () => {
  beforeAll(async (): Promise<void> => {
    await runWithClient(
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient
        yield* sql`DROP TABLE IF EXISTS projection_results`
        yield* sql`DROP TABLE IF EXISTS projection_state`
        yield* sql`DROP TABLE IF EXISTS processed_events`

        yield* sql`
          CREATE TABLE processed_events (
            event_id     TEXT PRIMARY KEY,
            processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
          )
        `
        yield* sql`
          CREATE TABLE projection_state (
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
      }),
    )
  })

  beforeEach(async (): Promise<void> => {
    await runWithClient(
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient
        yield* sql`TRUNCATE TABLE projection_results, projection_state, processed_events`
      }),
    )
  })

  it('同一イベントの重複配信を冪等に処理する', async (): Promise<void> => {
    const applier = createSqlProjectionApplier([makeProjector()])
    const message = makeMessage()

    await runWithClient(applier(message))
    await runWithClient(applier(message))

    const count = await runWithClient(
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient
        const rows = yield* sql<{ readonly count: string }>`
          SELECT COUNT(*)::text AS count FROM projection_results
        `
        return Number(rows[0].count)
      }),
    )

    expect(count).toBe(1)
  })

  it('順序不整合は ProjectionOrderError で失敗する', async (): Promise<void> => {
    const applier = createSqlProjectionApplier([makeProjector()])

    const outOfOrder = makeMessage({
      eventId: 'evt-2',
      streamVersion: 2,
    })

    const error = await Effect.runPromise(
      Effect.flip(Effect.provide(applier(outOfOrder), PgClientLive)),
    )

    expect(error).toBeInstanceOf(ProjectionOrderError)
  })
})
