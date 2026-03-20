import type { DomainEvent } from '@cqrs-micro/core'
import { SqlClient } from '@effect/sql'
import { Data, Effect, Layer } from 'effect'
import {
  ProjectionApplier,
  ProjectionApplierError,
  ProjectionOrderError,
} from '../projection-applier.js'
import type { ReceivedMessage } from '../received-message.js'
import type { Projector } from './projector.js'

class UnknownProjectorError extends Data.TaggedError('UnknownProjectorError')<{
  readonly eventType: string
}> {
  get message(): string {
    return `No projector found for eventType=${this.eventType}`
  }
}

const selectProjector = (
  projectors: readonly Projector[],
  eventType: string,
): Projector | undefined => projectors.find((p) => p.eventTypes.includes(eventType))

const toProjectionApplierError = (e: unknown): ProjectionApplierError =>
  new ProjectionApplierError({ originalError: e instanceof Error ? e : new Error(String(e)) })

const toDomainEvent = (message: ReceivedMessage): DomainEvent<unknown> => ({
  eventId: message.eventId,
  eventType: message.eventType,
  streamId: message.streamId,
  payload: message.body,
  metadata: message.metadata,
  occurredAt: message.occurredAt,
})

export const PgProjectionApplierLive = (
  projectors: readonly Projector[],
): Layer.Layer<ProjectionApplier, never, SqlClient.SqlClient> =>
  Layer.effect(
    ProjectionApplier,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient

      return {
        apply: (message: ReceivedMessage): Effect.Effect<void, ProjectionApplierError | ProjectionOrderError> =>
          sql
            .withTransaction(
              Effect.gen(function* () {
                const inserted = yield* sql<{ readonly event_id: string }>`
                  INSERT INTO messaging.processed_events (event_id, processed_at)
                  VALUES (${message.eventId}, NOW())
                  ON CONFLICT (event_id) DO NOTHING
                  RETURNING event_id
                `
                if (inserted.length === 0) {
                  return
                }

                const stateRows = yield* sql<{ readonly last_version: number }>`
                  SELECT last_version
                  FROM messaging.projection_state
                  WHERE stream_id = ${message.streamId}
                  FOR UPDATE
                `
                const lastVersion = stateRows[0]?.last_version ?? 0
                const expectedVersion = lastVersion + 1
                if (message.streamVersion !== expectedVersion) {
                  return yield* Effect.fail(
                    new ProjectionOrderError({
                      streamId: message.streamId,
                      expectedVersion,
                      actualVersion: message.streamVersion,
                    }),
                  )
                }

                const projector = selectProjector(projectors, message.eventType)
                if (!projector) {
                  return yield* Effect.fail(new UnknownProjectorError({ eventType: message.eventType }))
                }

                yield* Effect.provideService(projector.apply(toDomainEvent(message)), SqlClient.SqlClient, sql)

                yield* sql`
                  INSERT INTO messaging.projection_state (stream_id, last_version)
                  VALUES (${message.streamId}, ${message.streamVersion})
                  ON CONFLICT (stream_id)
                  DO UPDATE SET last_version = EXCLUDED.last_version
                `
              }),
            )
            .pipe(
              Effect.catchAll(
                (e): Effect.Effect<never, ProjectionApplierError | ProjectionOrderError> => {
                  if (e._tag === 'ProjectionOrderError') return Effect.fail(e)
                  return Effect.fail(toProjectionApplierError(e))
                },
              ),
            ),
      }
    }),
  )
