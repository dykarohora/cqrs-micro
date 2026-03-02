import { connect } from 'nats'
import type { ReceivedMessage } from '@cqrs-micro/messaging'
import { Config, type ConfigError, Effect, type Scope } from 'effect'
import { NatsConfig, ensureStreamAndConsumer, runConsumer } from './nats-consumer.js'

export type MessagingBackend = 'nats' | 'pubsub' | 'kafka'

export interface MessageSource {
  readonly backend: MessagingBackend
  readonly setup: Effect.Effect<void, unknown>
  readonly run: (
    processMessage: (msg: ReceivedMessage) => Effect.Effect<void, unknown>,
  ) => Effect.Effect<void, unknown, Scope.Scope>
}

const MessagingBackendConfig = Config.literal('nats', 'pubsub', 'kafka')('MESSAGING_BACKEND').pipe(
  Config.withDefault('nats'),
)

const UnsupportedBackendError = (backend: Exclude<MessagingBackend, 'nats'>): Error =>
  new Error(
    `[worker-pull] MESSAGING_BACKEND=${backend} は未実装です。現在は nats を使用してください。`,
  )

export const MessageSourceLive: Effect.Effect<MessageSource, ConfigError.ConfigError> = Effect.gen(
  function* () {
    const backend = yield* MessagingBackendConfig

    if (backend === 'nats') {
      const url = yield* NatsConfig.url
      const stream = yield* NatsConfig.stream
      const consumer = yield* NatsConfig.consumer
      const devEnsure = yield* Config.string('DEV_ENSURE_STREAM').pipe(Config.withDefault(''))

      const setup =
        devEnsure === 'true'
          ? Effect.acquireUseRelease(
              Effect.tryPromise((): Promise<import('nats').NatsConnection> => connect({ servers: url })),
              (nc): Effect.Effect<void, unknown> => ensureStreamAndConsumer(nc, stream, consumer, ['cqrs.events']),
              (nc): Effect.Effect<void> => Effect.tryPromise((): Promise<void> => nc.drain()).pipe(Effect.ignoreLogged),
            )
          : Effect.void

      return {
        backend,
        setup,
        run: runConsumer,
      } satisfies MessageSource
    }

    return {
      backend,
      setup: Effect.void,
      run: (): Effect.Effect<void, Error, Scope.Scope> => Effect.fail(UnsupportedBackendError(backend)),
    } satisfies MessageSource
  },
)
