import { inventoryProjector, invoiceProjector, orderProjector, PgClientLive } from '@cqrs-micro/db'
import type { ReceivedMessage } from '@cqrs-micro/messaging'
import { createSqlProjectionApplier } from '@cqrs-micro/messaging'
import { NodeRuntime } from '@effect/platform-node'
import { Config, Effect, Layer } from 'effect'
import { MessageSource } from './message-source.js'
import { NatsDlqLive, NatsMessageSourceLive } from './transports/nats/index.js'
import { PubSubMessageSourceLive } from './transports/pubsub/index.js'

const projectors = [orderProjector, invoiceProjector, inventoryProjector] as const
const applier = createSqlProjectionApplier(projectors)

const program = Effect.gen(function* () {
  const backend = yield* Config.string('MESSAGE_BACKEND').pipe(Config.withDefault('nats'))
  const source = yield* MessageSource

  yield* source.run((message: ReceivedMessage) =>
    Effect.gen(function* () {
      yield* Effect.log(
        `[worker-pull/${backend}] received eventId=${message.eventId} type=${message.eventType} stream=${message.streamId} version=${message.streamVersion} attempts=${message.attempts}`,
      )

      yield* applier(message).pipe(Effect.provide(PgClientLive))

      yield* Effect.log(
        `[worker-pull/${backend}] handled eventId=${message.eventId} type=${message.eventType} stream=${message.streamId} version=${message.streamVersion}`,
      )
    }),
  )
})

// MESSAGE_BACKEND=pubsub のとき Pub/Sub Pull、それ以外は NATS（デフォルト）
const MessageSourceLayer = Config.string('MESSAGE_BACKEND').pipe(
  Config.withDefault('nats'),
  Effect.map((backend) => (backend === 'pubsub' ? PubSubMessageSourceLive : NatsMessageSourceLive)),
  Layer.unwrapEffect,
)

const AppLayer = Layer.mergeAll(MessageSourceLayer, NatsDlqLive)

NodeRuntime.runMain(program.pipe(Effect.provide(AppLayer)))
