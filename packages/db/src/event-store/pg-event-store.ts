import type { DomainEvent, EventMetadata } from '@cqrs-micro/core'
import { ConcurrencyError } from '@cqrs-micro/core'
import { SqlClient } from '@effect/sql'
import * as PgClient from '@effect/sql-pg/PgClient'
import { Effect, Layer, Option } from 'effect'
import { EventStore } from './event-store.js'
import { EventStoreError } from './event-store-error.js'

export const PgEventStoreLive: Layer.Layer<EventStore, never, SqlClient.SqlClient | PgClient.PgClient> = Layer.effect(
  EventStore,
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient
    const pg = yield* PgClient.PgClient
    const getCurrentVersion = (streamId: string): Effect.Effect<number, EventStoreError> =>
      Effect.gen(function* () {
        const rows = yield* sql`
          SELECT COALESCE(MAX(stream_version), 0) AS current_version
          FROM events
          WHERE stream_id = ${streamId}
        `
        return Number(rows[0]?.current_version ?? 0)
      }).pipe(Effect.mapError((e) => new EventStoreError({ originalError: e })))

    return {
      appendToStream: <E>(streamId: string, events: readonly DomainEvent<E>[], expectedVersion: number) =>
        sql
          .withTransaction(
            Effect.gen(function* () {
              const currentVersion = yield* getCurrentVersion(streamId)
              if (currentVersion !== expectedVersion) {
                return yield* Effect.fail(
                  new ConcurrencyError({
                    streamId,
                    expectedVersion,
                    actualVersion: currentVersion,
                  }),
                )
              }

              let version = expectedVersion
              for (const event of events) {
                version++
                yield* sql`
                INSERT INTO events (event_id, stream_id, stream_version, event_type, payload, metadata, occurred_at)
                VALUES (${event.eventId}, ${streamId}, ${version}, ${event.eventType}, ${pg.json(event.payload)}, ${pg.json(event.metadata ?? {})}, ${event.occurredAt.toISOString()})
              `
                yield* sql`
                INSERT INTO outbox (event_id, stream_id, stream_version, event_type, payload, occurred_at)
                VALUES (${event.eventId}, ${streamId}, ${version}, ${event.eventType}, ${pg.json(event.payload)}, ${event.occurredAt.toISOString()})
              `
              }
              return { newVersion: version }
            }),
          )
          .pipe(
            Effect.catchSome((e) => {
              if (e instanceof Error && e.message.includes('uq_events_stream_version')) {
                return Option.some(
                  Effect.flatMap(getCurrentVersion(streamId), (actualVersion: number) =>
                    Effect.fail(new ConcurrencyError({ streamId, expectedVersion, actualVersion })),
                  ),
                )
              }
              return Option.none()
            }),
            Effect.mapError((e): ConcurrencyError | EventStoreError =>
              e._tag === 'ConcurrencyError' || e._tag === 'EventStoreError'
                ? e
                : new EventStoreError({ originalError: e }),
            ),
          ),

      readStream: <E>(streamId: string, fromVersion = 0) =>
        Effect.gen(function* () {
          const rows = yield* sql`
            SELECT event_id, stream_id, stream_version, event_type, payload, metadata, occurred_at
            FROM events
            WHERE stream_id = ${streamId} AND stream_version > ${fromVersion}
            ORDER BY stream_version ASC
          `
          return rows.map(
            (row): DomainEvent<E> => ({
              eventId: row.event_id as string,
              eventType: row.event_type as string,
              streamId: row.stream_id as string,
              payload: row.payload as E,
              metadata: (row.metadata ?? {}) as EventMetadata,
              occurredAt: new Date(row.occurred_at as string),
            }),
          )
        }).pipe(Effect.mapError((e) => new EventStoreError({ originalError: e }))),
    }
  }),
)
