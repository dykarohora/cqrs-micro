import type { DomainEvent } from '@cqrs-micro/core'
import { connect } from '@nats-io/transport-node'
import { Context, Effect, Layer } from 'effect'
import { NatsConfig } from './nats-consumer.js'

export interface DlqPayload {
  readonly event: DomainEvent<unknown> & { readonly streamVersion: number }
  readonly error: string
  readonly attempts: number
  readonly receivedAt: string
}

export class DlqPublisher extends Context.Tag('worker-pull/DlqPublisher')<
  DlqPublisher,
  { readonly publish: (payload: DlqPayload) => Effect.Effect<void> }
>() {}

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
