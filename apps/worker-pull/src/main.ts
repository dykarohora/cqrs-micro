import { inventoryProjector, invoiceProjector, orderProjector, PgClientLive } from '@cqrs-micro/db'
import type { ReceivedMessage } from '@cqrs-micro/messaging'
import { createSqlProjectionApplier, DlqPublisher, handleMessage } from '@cqrs-micro/messaging'
import { NodeRuntime } from '@effect/platform-node'
import { Config, Effect, Layer } from 'effect'
import { MessageSource, NatsMessageSourceLive } from './message-source.js'
import { NatsDlqLive } from './nats-dlq.js'

const projectors = [orderProjector, invoiceProjector, inventoryProjector] as const
const applier = createSqlProjectionApplier(projectors)

const program = Effect.gen(function* () {
  const maxAttempts = yield* Config.number('MAX_ATTEMPTS').pipe(Config.withDefault(10))
  const source = yield* MessageSource
  const dlq = yield* DlqPublisher

  yield* source.run((message: ReceivedMessage) =>
    Effect.gen(function* () {
      yield* Effect.log(
        `[worker-pull/${source.backend}] received eventId=${message.eventId} type=${message.eventType} stream=${message.streamId} version=${message.streamVersion} attempts=${message.attempts}`,
      )

      yield* handleMessage({ applier, dlq, maxAttempts }, message).pipe(Effect.provide(PgClientLive))

      yield* Effect.log(
        `[worker-pull/${source.backend}] handled eventId=${message.eventId} type=${message.eventType} stream=${message.streamId} version=${message.streamVersion}`,
      )
    }),
  )
}).pipe(Effect.scoped)

const AppLayer = Layer.mergeAll(NatsMessageSourceLive, NatsDlqLive)

NodeRuntime.runMain(program.pipe(Effect.provide(AppLayer)))
