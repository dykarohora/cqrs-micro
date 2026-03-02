import { connect } from 'nats'
import {
  PgClientLive,
  inventoryProjector,
  invoiceProjector,
  orderProjector,
} from '@cqrs-micro/db'
import { createSqlProjectionApplier, handleMessage } from '@cqrs-micro/messaging'
import type { ReceivedMessage } from '@cqrs-micro/messaging'
import { Config, Effect } from 'effect'
import { NodeRuntime } from '@effect/platform-node'
import { MessageSourceLive } from './message-source.js'
import { createNatsDlq } from './nats-dlq.js'

const projectors = [orderProjector, invoiceProjector, inventoryProjector] as const
const applier = createSqlProjectionApplier(projectors)

const program = Effect.gen(function* () {
  const maxAttempts = yield* Config.number('MAX_ATTEMPTS').pipe(Config.withDefault(10))
  const source = yield* MessageSourceLive
  const url = yield* Config.string('NATS_URL').pipe(Config.withDefault('nats://127.0.0.1:4222'))

  const nc = yield* Effect.tryPromise((): Promise<import('nats').NatsConnection> => connect({ servers: url }))
  const dlq = createNatsDlq(nc)

  yield* source.setup

  yield* source.run((message: ReceivedMessage): Effect.Effect<void, unknown, never> =>
    Effect.gen(function* () {
      yield* Effect.sync((): void =>
        console.log(
          `[worker-pull/${source.backend}] received eventId=${message.eventId} type=${message.eventType} stream=${message.streamId} version=${message.streamVersion} attempts=${message.attempts}`,
        ),
      )

      yield* handleMessage({ applier, dlq, maxAttempts }, message).pipe(
        Effect.provide(PgClientLive),
      )

      yield* Effect.sync((): void =>
        console.log(
          `[worker-pull/${source.backend}] handled eventId=${message.eventId} type=${message.eventType} stream=${message.streamId} version=${message.streamVersion}`,
        ),
      )
    }),
  )
}).pipe(Effect.scoped)

NodeRuntime.runMain(program)
