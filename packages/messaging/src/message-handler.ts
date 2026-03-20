import type { DomainEvent } from '@cqrs-micro/core'
import type { Projector } from '@cqrs-micro/db'
import { SqlClient } from '@effect/sql'
import type { SqlError } from '@effect/sql/SqlError'
import { Data, Effect } from 'effect'
import type { ReceivedMessage } from './received-message.js'

const toDomainEvent = (message: ReceivedMessage): DomainEvent<unknown> => ({
  eventId: message.eventId,
  eventType: message.eventType,
  streamId: message.streamId,
  payload: message.body,
  metadata: message.metadata,
  occurredAt: message.occurredAt,
})

export class UnknownProjectorError extends Data.TaggedError('UnknownProjectorError')<{
  readonly eventType: string
}> {
  get message(): string {
    return `No projector found for eventType=${this.eventType}`
  }
}

export class ProjectionOrderError extends Data.TaggedError('ProjectionOrderError')<{
  readonly streamId: string
  readonly expectedVersion: number
  readonly actualVersion: number
}> {
  get message(): string {
    return `Out-of-order event for ${this.streamId}: expected=${this.expectedVersion}, actual=${this.actualVersion}`
  }
}

export const selectProjector = (
  projectors: readonly Projector[],
  eventType: string,
): Projector | undefined => projectors.find((projector: Projector) => projector.eventTypes.includes(eventType))

export const createSqlProjectionApplier =
  (
    projectors: readonly Projector[],
  ): ((
    message: ReceivedMessage,
  ) => Effect.Effect<void, UnknownProjectorError | ProjectionOrderError | SqlError, SqlClient.SqlClient>) =>
  (
    message: ReceivedMessage,
  ): Effect.Effect<void, UnknownProjectorError | ProjectionOrderError | SqlError, SqlClient.SqlClient> =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient
      const event = toDomainEvent(message)

      yield* sql.withTransaction(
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

          yield* projector.apply(event)

          yield* sql`
            INSERT INTO messaging.projection_state (stream_id, last_version)
            VALUES (${message.streamId}, ${message.streamVersion})
            ON CONFLICT (stream_id)
            DO UPDATE SET last_version = EXCLUDED.last_version
          `
        }),
      )
    })
