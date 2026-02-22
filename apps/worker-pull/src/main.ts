import { connect } from 'nats'
import {
  PgClientLive,
  inventoryProjector,
  invoiceProjector,
  orderProjector,
} from '@cqrs-micro/db'
import { createSqlProjectionApplier, handleMessage } from '@cqrs-micro/messaging'
import { Config, Effect } from 'effect'
import { NodeRuntime } from '@effect/platform-node'
import { NatsConfig, runConsumer, ensureStreamAndConsumer } from './nats-consumer.js'
import { createNatsDlq } from './nats-dlq.js'

const projectors = [orderProjector, invoiceProjector, inventoryProjector] as const
const applier = createSqlProjectionApplier(projectors)

const program = Effect.gen(function* () {
  const url = yield* NatsConfig.url
  const maxAttempts = yield* NatsConfig.maxAttempts
  const stream = yield* NatsConfig.stream
  const consumer = yield* NatsConfig.consumer
  const devEnsure = yield* Config.string('DEV_ENSURE_STREAM').pipe(Config.withDefault(''))

  const nc = yield* Effect.tryPromise(() => connect({ servers: url }))
  const dlq = createNatsDlq(nc)

  if (devEnsure === 'true') {
    yield* ensureStreamAndConsumer(nc, stream, consumer, ['cqrs.events'])
  }

  yield* runConsumer((message) =>
    Effect.gen(function* () {
      yield* Effect.sync(() =>
        console.log(
          `[worker-pull] received eventId=${message.eventId} type=${message.eventType} stream=${message.streamId} version=${message.streamVersion} attempts=${message.attempts}`,
        ),
      )

      yield* handleMessage({ applier, dlq, maxAttempts }, message).pipe(
        Effect.provide(PgClientLive),
      )

      yield* Effect.sync(() =>
        console.log(
          `[worker-pull] handled eventId=${message.eventId} type=${message.eventType} stream=${message.streamId} version=${message.streamVersion}`,
        ),
      )
    }),
  )
}).pipe(Effect.scoped)

NodeRuntime.runMain(program)
