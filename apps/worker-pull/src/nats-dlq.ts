import { DlqPublisher } from '@cqrs-micro/messaging'
import { connect } from '@nats-io/transport-node'
import { type ConfigError, Effect, Layer } from 'effect'
import { NatsConfig } from './nats-consumer.js'

export const NatsDlqLive = Layer.scoped(
  DlqPublisher,
  Effect.gen(function* () {
    const url = yield* NatsConfig.url

    // DLQ publish 用の NATS 接続を確立し、Scope 終了時に drain する
    const nc = yield* Effect.acquireRelease(
      Effect.tryPromise(() => connect({ servers: url })),
      (nc) => Effect.tryPromise(() => nc.drain()).pipe(Effect.ignoreLogged),
    )

    return {
      publish: (payload) =>
        Effect.sync(() => {
          nc.publish('dlq.projections', new TextEncoder().encode(JSON.stringify(payload)))
        }),
    }
  }),
)
