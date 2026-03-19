import type { ReceivedMessage } from '@cqrs-micro/messaging'
import { Context, type Effect, Layer } from 'effect'
import { runConsumer } from './nats-consumer.js'

export type MessagingBackend = 'nats' | 'pubsub' | 'kafka'

export class MessageSource extends Context.Tag('worker-pull/MessageSource')<
  MessageSource,
  {
    readonly backend: MessagingBackend
    readonly run: (
      processMessage: (msg: ReceivedMessage) => Effect.Effect<void, unknown>,
    ) => Effect.Effect<void, unknown, never>
  }
>() {}

export const NatsMessageSourceLive: Layer.Layer<MessageSource, unknown, never> = Layer.succeed(MessageSource, {
  backend: 'nats' as const,
  run: runConsumer,
})
