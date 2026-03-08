import type { DomainEvent } from '@cqrs-micro/core'
import { ConcurrencyError, EventMetadata } from '@cqrs-micro/core'
import { SqlClient, SqlSchema } from '@effect/sql'
import * as PgClient from '@effect/sql-pg/PgClient'
import { Effect, Layer, pipe, Schema } from 'effect'
import { EventStore } from './event-store.js'
import { EventStoreError } from './event-store-error.js'

const EventRowSchema = Schema.Struct({
  event_id: Schema.String,
  stream_id: Schema.String,
  stream_version: Schema.Number,
  event_type: Schema.String,
  payload: Schema.Unknown,
  metadata: EventMetadata,
  occurred_at: Schema.DateFromSelf,
})

export const PgEventStoreLive: Layer.Layer<EventStore, never, SqlClient.SqlClient | PgClient.PgClient> = Layer.effect(
  EventStore,
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient
    const pg = yield* PgClient.PgClient

    const toEventStoreError = (e: unknown): EventStoreError =>
      new EventStoreError({ originalError: e instanceof Error ? e : new Error(String(e)) })

    const readStreamQuery = SqlSchema.findAll({
      Request: Schema.Struct({ streamId: Schema.String, fromVersion: Schema.Number }),
      Result: EventRowSchema,
      execute: ({ streamId, fromVersion }) =>
        sql`
          SELECT event_id, stream_id, stream_version, event_type, payload, metadata, occurred_at
          FROM events
          WHERE stream_id = ${streamId} AND stream_version > ${fromVersion}
          ORDER BY stream_version ASC
        `,
    })

    const getCurrentVersion = (streamId: string): Effect.Effect<number, EventStoreError> =>
      pipe(
        streamId,
        SqlSchema.single({
          Request: Schema.String,
          Result: Schema.Struct({ current_version: Schema.Number }),
          execute: (id) =>
            sql`SELECT COALESCE(MAX(stream_version), 0) AS current_version FROM events WHERE stream_id = ${id}`,
        }),
        Effect.map((row) => row.current_version),
        Effect.mapError(toEventStoreError),
      )

    return {
      appendToStream: <E>(streamId: string, events: readonly DomainEvent<E>[], expectedVersion: number) =>
        sql
          .withTransaction(
            Effect.gen(function* () {
              const currentVersion = yield* getCurrentVersion(streamId)
              if (currentVersion !== expectedVersion) {
                return yield* new ConcurrencyError({
                  streamId,
                  expectedVersion,
                  actualVersion: currentVersion,
                })
              }

              let version = expectedVersion

              for (const event of events) {
                version++
                yield* sql`INSERT INTO events ${sql.insert({
                  event_id: event.eventId,
                  stream_id: streamId,
                  stream_version: version,
                  event_type: event.eventType,
                  payload: pg.json(event.payload),
                  metadata: pg.json(event.metadata ?? {}),
                  occurred_at: event.occurredAt.toISOString(),
                })}`
                yield* sql`INSERT INTO outbox ${sql.insert({
                  event_id: event.eventId,
                  stream_id: streamId,
                  stream_version: version,
                  event_type: event.eventType,
                  payload: pg.json(event.payload),
                  occurred_at: event.occurredAt.toISOString(),
                })}`
              }
              return { newVersion: version }
            }),
          )
          .pipe(
            Effect.catchAll((e): Effect.Effect<never, ConcurrencyError | EventStoreError> => {
              if (e._tag === 'ConcurrencyError') return Effect.fail(e)
              if (e._tag === 'EventStoreError') return Effect.fail(e)

              return pipe(
                getCurrentVersion(streamId),
                Effect.flatMap(
                  (actualVersion): Effect.Effect<never, ConcurrencyError | EventStoreError> =>
                    actualVersion !== expectedVersion
                      ? Effect.fail(new ConcurrencyError({ streamId, expectedVersion, actualVersion }))
                      : Effect.fail(toEventStoreError(e)),
                ),
              )
            }),
          ),

      readStream: <E>(streamId: string, fromVersion = 0) =>
        readStreamQuery({ streamId, fromVersion }).pipe(
          Effect.map((rows) =>
            rows.map(
              (row): DomainEvent<E> => ({
                eventId: row.event_id,
                eventType: row.event_type,
                streamId: row.stream_id,
                payload: row.payload as E,
                metadata: row.metadata,
                occurredAt: row.occurred_at,
              }),
            ),
          ),
          Effect.mapError(toEventStoreError),
        ),
    }
  }),
)
