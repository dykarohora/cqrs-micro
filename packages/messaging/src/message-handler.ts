import type { DomainEvent } from '@cqrs-micro/core'
import type { Projector } from '@cqrs-micro/db'
import { SqlClient } from '@effect/sql'
import { Effect } from 'effect'
import type { DlqPublisher } from './dlq.js'
import type { ReceivedMessage } from './received-message.js'

const toDomainEvent = (message: ReceivedMessage): DomainEvent => ({
  eventId: message.eventId,
  eventType: message.eventType,
  streamId: message.streamId,
  payload: message.body,
  metadata: message.metadata,
  occurredAt: message.occurredAt,
})

const toErrorString = (error: unknown): string =>
  error instanceof Error ? `${error.name}: ${error.message}` : String(error)

export interface HandleMessageOptions<R = never> {
  readonly applier: (message: ReceivedMessage) => Effect.Effect<void, unknown, R>
  readonly dlq: DlqPublisher
  readonly maxAttempts?: number
}

export class UnknownProjectorError extends Error {
  constructor(eventType: string) {
    super(`No projector found for eventType=${eventType}`)
    this.name = 'UnknownProjectorError'
  }
}

export const selectProjector = (
  projectors: readonly Projector[],
  eventType: string,
): Projector | undefined => projectors.find((projector) => projector.eventTypes.includes(eventType))

export interface CreateApplierOptions {
  readonly projectors: readonly Projector[]
  readonly applyProjector: (projector: Projector, message: ReceivedMessage) => Effect.Effect<void, unknown>
}

export const createProjectorApplier = (options: CreateApplierOptions) => (message: ReceivedMessage) =>
  Effect.gen(function* () {
    const projector = selectProjector(options.projectors, message.eventType)
    if (!projector) {
      return yield* Effect.fail(new UnknownProjectorError(message.eventType))
    }
    return yield* options.applyProjector(projector, message)
  })

export class ProjectionOrderError extends Error {
  constructor(
    readonly streamId: string,
    readonly expectedVersion: number,
    readonly actualVersion: number,
  ) {
    super(`Out-of-order event for ${streamId}: expected=${expectedVersion}, actual=${actualVersion}`)
    this.name = 'ProjectionOrderError'
  }
}

export const createSqlProjectionApplier = (projectors: readonly Projector[]) => (message: ReceivedMessage) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient
    const event = toDomainEvent(message)

    yield* sql.withTransaction(
      Effect.gen(function* () {
        const inserted = yield* sql<{ readonly event_id: string }>`
          INSERT INTO processed_events (event_id, processed_at)
          VALUES (${message.eventId}, NOW())
          ON CONFLICT (event_id) DO NOTHING
          RETURNING event_id
        `
        const isDuplicate = inserted.length === 0
        if (isDuplicate) {
          return
        }

        const stateRows = yield* sql<{ readonly last_version: number }>`
          SELECT last_version
          FROM projection_state
          WHERE stream_id = ${message.streamId}
          FOR UPDATE
        `
        const lastVersion = stateRows[0]?.last_version ?? 0
        const expectedVersion = lastVersion + 1
        if (message.streamVersion !== expectedVersion) {
          return yield* Effect.fail(
            new ProjectionOrderError(message.streamId, expectedVersion, message.streamVersion),
          )
        }

        const projector = selectProjector(projectors, message.eventType)
        if (!projector) {
          return yield* Effect.fail(new UnknownProjectorError(message.eventType))
        }

        yield* projector.apply(event)

        yield* sql`
          INSERT INTO projection_state (stream_id, last_version)
          VALUES (${message.streamId}, ${message.streamVersion})
          ON CONFLICT (stream_id)
          DO UPDATE SET last_version = EXCLUDED.last_version
        `
      }),
    )
  })

export const handleMessage = <R>(
  options: HandleMessageOptions<R>,
  message: ReceivedMessage,
): Effect.Effect<void, unknown, R> => {
  const maxAttempts = options.maxAttempts ?? 10
  const event = toDomainEvent(message)

  return options.applier(message).pipe(
    Effect.flatMap(() => message.ack()),
    Effect.catchAll((error) =>
      message.attempts >= maxAttempts
        ? options.dlq.publish({
            event: { ...event, streamVersion: message.streamVersion },
            error: toErrorString(error),
            attempts: message.attempts,
            receivedAt: message.receivedAt.toISOString(),
          }).pipe(Effect.flatMap(() => message.ack()))
        : message.nack(),
    ),
  )
}
