import {
  inventoryProjector,
  invoiceProjector,
  orderProjector,
  PgClientLive,
  PgProjectionApplierLive,
  ProjectionApplier,
} from '@cqrs-micro/read-model'
import type { ReceivedMessage } from '@cqrs-micro/read-model'
import { NodeRuntime } from '@effect/platform-node'
import { Config, Effect, Layer } from 'effect'
import { MessageSourceService } from './message-source.js'
import { NatsMessageSourceWithDlqLive } from './transports/nats/index.js'
import { PubSubMessageSourceLive } from './transports/pubsub/index.js'

const projectors = [orderProjector, invoiceProjector, inventoryProjector] as const

const program = Effect.gen(function* () {
  const backend = yield* Config.string('MESSAGE_BACKEND').pipe(Config.withDefault('nats'))
  const source = yield* MessageSourceService
  const applier = yield* ProjectionApplier

  yield* source.run((message: ReceivedMessage) =>
    Effect.gen(function* () {
      yield* Effect.log(
        `[worker-pull/${backend}] received eventId=${message.eventId} type=${message.eventType} stream=${message.streamId} version=${message.streamVersion} attempts=${message.attempts}`,
      )

      yield* applier.apply(message)

      yield* Effect.log(
        `[worker-pull/${backend}] handled eventId=${message.eventId} type=${message.eventType} stream=${message.streamId} version=${message.streamVersion}`,
      )
    }),
  )
})

// MESSAGE_BACKEND=pubsub のとき Pub/Sub Pull、それ以外は NATS（デフォルト）
const MessageSourceLayer = Config.string('MESSAGE_BACKEND').pipe(
  Config.withDefault('nats'),
  Effect.map((backend) => (backend === 'pubsub' ? PubSubMessageSourceLive : NatsMessageSourceWithDlqLive)),
  Layer.unwrapEffect,
)

const ProjectionApplierLayer = PgProjectionApplierLive([...projectors]).pipe(Layer.provide(PgClientLive))

const AppLayer = Layer.mergeAll(MessageSourceLayer, ProjectionApplierLayer)

NodeRuntime.runMain(program.pipe(Effect.provide(AppLayer)))
