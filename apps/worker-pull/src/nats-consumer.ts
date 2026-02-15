import { AckPolicy, connect, type JsMsg, type NatsConnection } from 'nats'
import type { EventMetadata } from '@cqrs-micro/core'
import type { ReceivedMessage } from '@cqrs-micro/messaging'
import { Config, type ConfigError, Effect, type Scope } from 'effect'
import type { UnknownException } from 'effect/Cause'

export type JetStreamEnvelope = {
  readonly eventId: string
  readonly streamId: string
  readonly streamVersion: number
  readonly eventType: string
  readonly occurredAt?: string
  readonly payload: unknown
  readonly metadata?: Record<string, unknown>
}

export const decodeJsMsg = (msg: JsMsg): JetStreamEnvelope =>
  JSON.parse(new TextDecoder().decode(msg.data)) as JetStreamEnvelope

export const toReceivedMessage = (msg: JsMsg): ReceivedMessage => {
  const envelope = decodeJsMsg(msg)
  const metadata =
    envelope.metadata && typeof envelope.metadata === 'object'
      ? (envelope.metadata as EventMetadata)
      : undefined

  return {
    body: envelope.payload,
    eventId: envelope.eventId,
    streamId: envelope.streamId,
    streamVersion: envelope.streamVersion,
    eventType: envelope.eventType,
    occurredAt: envelope.occurredAt ? new Date(envelope.occurredAt) : new Date(),
    attempts: msg.info.deliveryCount,
    receivedAt: new Date(),
    ack: () => Effect.sync(() => { msg.ack() }),
    nack: () => Effect.sync(() => { msg.nak() }),
    ...(metadata ? { metadata } : {}),
  }
}

export const NatsConfig = {
  url: Config.string('NATS_URL').pipe(Config.withDefault('nats://127.0.0.1:4222')),
  stream: Config.string('NATS_STREAM').pipe(Config.withDefault('CQRS_EVENTS')),
  consumer: Config.string('NATS_CONSUMER').pipe(Config.withDefault('cqrs-worker-pull')),
  maxAttempts: Config.number('MAX_ATTEMPTS').pipe(Config.withDefault(10)),
}

export const runConsumer = (
  processMessage: (msg: ReceivedMessage) => Effect.Effect<void, unknown>,
): Effect.Effect<void, ConfigError.ConfigError | UnknownException, Scope.Scope> =>
  Effect.gen(function* () {
    const url = yield* NatsConfig.url
    const stream = yield* NatsConfig.stream
    const durable = yield* NatsConfig.consumer

    const nc: NatsConnection = yield* Effect.tryPromise(() => connect({ servers: url }))

    yield* Effect.addFinalizer(() =>
      Effect.tryPromise(() => nc.drain()).pipe(Effect.ignoreLogged),
    )

    const js = nc.jetstream()
    const consumer = yield* Effect.tryPromise(() => js.consumers.get(stream, durable))
    const messages = yield* Effect.tryPromise(() => consumer.consume())

    yield* Effect.tryPromise(() =>
      (async () => {
        for await (const msg of messages) {
          try {
            const receivedMessage = toReceivedMessage(msg)
            await Effect.runPromise(processMessage(receivedMessage))
          } catch (error) {
            console.warn(
              `worker-pull process error: ${error instanceof Error ? error.message : String(error)}`,
            )
            msg.nak()
          }
        }
      })(),
    )
  })

export const ensureStreamAndConsumer = (
  nc: NatsConnection,
  streamName: string,
  consumerName: string,
  subjects: readonly string[],
): Effect.Effect<void, UnknownException> =>
  Effect.gen(function* () {
    const jsm = yield* Effect.tryPromise(() => nc.jetstreamManager())
    yield* Effect.tryPromise(() =>
      jsm.streams.add({ name: streamName, subjects: [...subjects] }),
    ).pipe(Effect.ignoreLogged)
    yield* Effect.tryPromise(() =>
      jsm.consumers.add(streamName, {
        durable_name: consumerName,
        ack_policy: AckPolicy.Explicit,
        filter_subject: subjects[0],
      }),
    ).pipe(Effect.ignoreLogged)
  })
