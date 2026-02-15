import {
  PgClientLive,
  SqlClient,
  inventoryProjector,
  invoiceProjector,
  orderProjector,
} from '@cqrs-micro/db'
import { createSqlProjectionApplier, handleMessage, type DlqPublisher } from '@cqrs-micro/messaging'
import { Effect } from 'effect'

interface OutboxRow {
  readonly outbox_id: number
  readonly event_id: string
  readonly stream_id: string
  readonly stream_version: number
  readonly event_type: string
  readonly payload: unknown
  readonly occurred_at: string
}

const projectors = [orderProjector, invoiceProjector, inventoryProjector] as const
const applier = createSqlProjectionApplier(projectors)

const dlq: DlqPublisher = {
  publish: (payload) =>
    Effect.logWarning(
      JSON.stringify({
        type: 'dlq',
        ...payload,
      }),
    ),
}

const fetchNextOutbox = (sql: SqlClient.SqlClient) =>
  Effect.gen(function* () {
    const rows = yield* sql<OutboxRow>`
    SELECT outbox_id, event_id, stream_id, stream_version, event_type, payload, occurred_at
    FROM outbox
    WHERE published_at IS NULL
    ORDER BY outbox_id ASC
    LIMIT 1
  `
    return rows[0]
  })

const markPublished = (sql: SqlClient.SqlClient, outboxId: number) =>
  Effect.gen(function* () {
    yield* sql`
      UPDATE outbox
      SET published_at = NOW()
      WHERE outbox_id = ${outboxId}
    `
  })

const attemptsByEventId = new Map<string, number>()

const step =
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient
    const row = yield* fetchNextOutbox(sql)
    if (!row) {
      yield* Effect.sleep('1 second')
      return
    }

    const attempts = (attemptsByEventId.get(row.event_id) ?? 0) + 1
    attemptsByEventId.set(row.event_id, attempts)

    const message = {
      body: row.payload,
      eventId: row.event_id,
      streamId: row.stream_id,
      streamVersion: Number(row.stream_version),
      eventType: row.event_type,
      occurredAt: new Date(row.occurred_at),
      attempts,
      receivedAt: new Date(),
      ack: () =>
        markPublished(sql, row.outbox_id).pipe(
          Effect.tap(() =>
            Effect.sync(() => {
              attemptsByEventId.delete(row.event_id)
            }),
          ),
        ),
      nack: () => Effect.fail(new Error('nack')),
    } as const

    const result = yield* Effect.either(handleMessage({ applier, dlq, maxAttempts: 10 }, message))
    if (result._tag === 'Left') {
      yield* Effect.logWarning(
        `worker-pull retry scheduled: eventId=${row.event_id} streamId=${row.stream_id} attempts=${attempts}`,
      )
      yield* Effect.sleep('500 millis')
    }
  })

const program = Effect.gen(function* () {
  while (true) {
    yield* step
  }
})

Effect.runFork(program.pipe(Effect.provide(PgClientLive)))
