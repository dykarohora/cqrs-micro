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

type OutboxRecord = {
  readonly event_id: string
  readonly stream_id: string
  readonly stream_version: number
  readonly event_type: string
  readonly occurred_at?: string
  readonly payload: unknown
  readonly metadata?: Record<string, unknown> | string
}

type DebeziumEnvelope = {
  readonly payload: unknown
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

const hasString = (obj: Record<string, unknown>, key: string): boolean =>
  key in obj && typeof obj[key] === 'string'

const hasNumber = (obj: Record<string, unknown>, key: string): boolean =>
  key in obj && typeof obj[key] === 'number'

const isJetStreamEnvelope = (value: unknown): value is JetStreamEnvelope =>
  isObject(value)
  && hasString(value, 'eventId')
  && hasString(value, 'streamId')
  && hasNumber(value, 'streamVersion')
  && hasString(value, 'eventType')
  && 'payload' in value

const isOutboxRecord = (value: unknown): value is OutboxRecord =>
  isObject(value)
  && hasString(value, 'event_id')
  && hasString(value, 'stream_id')
  && hasNumber(value, 'stream_version')
  && hasString(value, 'event_type')
  && 'payload' in value

const isDebeziumEnvelope = (value: unknown): value is DebeziumEnvelope =>
  isObject(value) && 'payload' in value

const parseJsonIfString = (value: unknown): unknown => {
  if (typeof value !== 'string') {
    return value
  }
  try {
    return JSON.parse(value) as unknown
  } catch {
    return value
  }
}

const outboxToEnvelope = (record: OutboxRecord): JetStreamEnvelope => ({
  eventId: record.event_id,
  streamId: record.stream_id,
  streamVersion: record.stream_version,
  eventType: record.event_type,
  payload: parseJsonIfString(record.payload),
  ...(record.occurred_at ? { occurredAt: record.occurred_at } : {}),
  ...(record.metadata && isObject(parseJsonIfString(record.metadata))
    ? { metadata: parseJsonIfString(record.metadata) as Record<string, unknown> }
    : {}),
})

export const decodeJsMsg = (msg: JsMsg): JetStreamEnvelope => {
  const parsed = JSON.parse(new TextDecoder().decode(msg.data)) as unknown

  if (isJetStreamEnvelope(parsed)) {
    return parsed
  }
  if (isOutboxRecord(parsed)) {
    return outboxToEnvelope(parsed)
  }
  if (isDebeziumEnvelope(parsed) && isOutboxRecord(parsed.payload)) {
    return outboxToEnvelope(parsed.payload)
  }

  throw new Error('Unsupported message format')
}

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
    ack: (): Effect.Effect<void> => Effect.sync((): void => { msg.ack() }),
    nack: (): Effect.Effect<void> => Effect.sync((): void => { msg.nak() }),
    ...(metadata ? { metadata } : {}),
  }
}

export const NatsConfig = {
  url: Config.string('NATS_URL').pipe(Config.withDefault('nats://127.0.0.1:4222')),
  stream: Config.string('NATS_STREAM').pipe(Config.withDefault('CQRS_EVENTS')),
  consumer: Config.string('NATS_CONSUMER').pipe(Config.withDefault('cqrs-worker-pull')),
}

export const runConsumer = (
  processMessage: (msg: ReceivedMessage) => Effect.Effect<void, unknown>,
): Effect.Effect<void, ConfigError.ConfigError | UnknownException, Scope.Scope> =>
  Effect.gen(function* () {
    const url = yield* NatsConfig.url
    const stream = yield* NatsConfig.stream
    const durable = yield* NatsConfig.consumer

    const nc: NatsConnection = yield* Effect.tryPromise((): Promise<NatsConnection> => connect({ servers: url }))

    yield* Effect.addFinalizer((): Effect.Effect<void> =>
      Effect.tryPromise((): Promise<void> => nc.drain()).pipe(Effect.ignoreLogged),
    )

    const js = nc.jetstream()
    const consumer = yield* Effect.tryPromise((): Promise<any> => js.consumers.get(stream, durable))
    const messages = yield* Effect.tryPromise((): Promise<any> => consumer.consume())

    yield* Effect.tryPromise((): Promise<void> =>
      (async (): Promise<any> => {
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
    const jsm = yield* Effect.tryPromise((): Promise<any> => nc.jetstreamManager())
    yield* Effect.tryPromise((): Promise<any> =>
      jsm.streams.add({ name: streamName, subjects: [...subjects] }),
    ).pipe(Effect.ignoreLogged)
    yield* Effect.tryPromise((): Promise<any> =>
      jsm.consumers.add(streamName, {
        durable_name: consumerName,
        ack_policy: AckPolicy.Explicit,
        filter_subject: subjects[0],
      }),
    ).pipe(Effect.ignoreLogged)
  })
