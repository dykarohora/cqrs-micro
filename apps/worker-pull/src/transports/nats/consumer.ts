import type { EventMetadata } from '@cqrs-micro/core'
import type { ReceivedMessage } from '@cqrs-micro/read-model'
import { type JsMsg, jetstream } from '@nats-io/jetstream'
import { connect, type NatsConnection } from '@nats-io/transport-node'
import { Config, type ConfigError, Console, Effect, pipe, Schema, Stream } from 'effect'
import { UnknownException } from 'effect/Cause'
import { UnsupportedMessageFormatError } from '../unsupported-message-format-error.js'
import type { DlqPublisher } from './dlq.js'

// JsMsg として直接 publish された場合の形式（camelCase）
const JetStreamEnvelopeSchema = Schema.Struct({
  eventId: Schema.String,
  streamId: Schema.String,
  streamVersion: Schema.Number,
  eventType: Schema.String,
  occurredAt: Schema.optional(Schema.String),
  payload: Schema.Unknown,
  metadata: Schema.optional(Schema.Record({ key: Schema.String, value: Schema.Unknown })),
})

// Debezium が event_store.events を CDC した場合の形式（snake_case）
const EventRecordSchema = Schema.Struct({
  event_id: Schema.String,
  stream_id: Schema.String,
  stream_version: Schema.Number,
  event_type: Schema.String,
  occurred_at: Schema.optional(Schema.String),
  payload: Schema.Unknown,
  metadata: Schema.optional(Schema.Union(Schema.Record({ key: Schema.String, value: Schema.Unknown }), Schema.String)),
})

type EventRecord = Schema.Schema.Type<typeof EventRecordSchema>

// Debezium の ExtractNewRecordState transform 後の形式（payload フィールドに EventRecord）
const DebeziumEnvelopeSchema = Schema.Struct({
  payload: EventRecordSchema,
})

const isJetStreamEnvelope = Schema.is(JetStreamEnvelopeSchema)
const isEventRecord = Schema.is(EventRecordSchema)
const isDebeziumEnvelope = Schema.is(DebeziumEnvelopeSchema)

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null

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

const fromJetStreamEnvelope = (
  parsed: Schema.Schema.Type<typeof JetStreamEnvelopeSchema>,
  msg: JsMsg,
): ReceivedMessage => ({
  body: parsed.payload,
  eventId: parsed.eventId,
  streamId: parsed.streamId,
  streamVersion: parsed.streamVersion,
  eventType: parsed.eventType,
  occurredAt: parsed.occurredAt ? new Date(parsed.occurredAt) : new Date(),
  attempts: msg.info.deliveryCount,
  receivedAt: new Date(),
  ...(isObject(parsed.metadata) ? { metadata: parsed.metadata as EventMetadata } : {}),
})

const fromEventRecord = (record: EventRecord, msg: JsMsg): ReceivedMessage => {
  const metadata = parseJsonIfString(record.metadata)
  return {
    body: parseJsonIfString(record.payload),
    eventId: record.event_id,
    streamId: record.stream_id,
    streamVersion: record.stream_version,
    eventType: record.event_type,
    occurredAt: record.occurred_at ? new Date(record.occurred_at) : new Date(),
    attempts: msg.info.deliveryCount,
    receivedAt: new Date(),
    ...(isObject(metadata) ? { metadata: metadata as EventMetadata } : {}),
  }
}

export const decodeJsMsg = (msg: JsMsg): Effect.Effect<ReceivedMessage, UnsupportedMessageFormatError> =>
  Effect.try({
    try: () => JSON.parse(new TextDecoder().decode(msg.data)) as unknown,
    catch: (e) => new UnsupportedMessageFormatError({ reason: `JSON parse failed: ${String(e)}` }),
  }).pipe(
    Effect.flatMap((parsed) => {
      if (isJetStreamEnvelope(parsed)) {
        return Effect.succeed(fromJetStreamEnvelope(parsed, msg))
      }
      if (isEventRecord(parsed)) {
        return Effect.succeed(fromEventRecord(parsed, msg))
      }
      if (isDebeziumEnvelope(parsed)) {
        return Effect.succeed(fromEventRecord(parsed.payload, msg))
      }
      return Effect.fail(
        new UnsupportedMessageFormatError({
          reason: 'no matching schema (JetStreamEnvelope / EventRecord / DebeziumEnvelope)',
        }),
      )
    }),
  )

export const NatsConfig = {
  url: Config.string('NATS_URL').pipe(Config.withDefault('nats://127.0.0.1:4222')),
  stream: Config.string('NATS_STREAM').pipe(Config.withDefault('CQRS_EVENTS')),
  consumer: Config.string('NATS_CONSUMER').pipe(Config.withDefault('cqrs-worker-pull')),
}

// nc → JsMsg の Stream に変換する
// durable consumer は再起動後も消費位置（cursor）を記憶している
// Pull なので worker 側のペースでメッセージを取得できる（バックプレッシャー）
const openMessageStream = (
  nc: NatsConnection,
  stream: string,
  durable: string,
): Stream.Stream<JsMsg, UnknownException> =>
  pipe(
    Stream.fromEffect(
      Effect.tryPromise(async () => {
        const consumer = await jetstream(nc).consumers.get(stream, durable)
        return await consumer.consume()
      }),
    ),
    Stream.flatMap((messages) => Stream.fromAsyncIterable(messages, (e) => new UnknownException(e))),
  )

const DEFAULT_MAX_ATTEMPTS = 10

const toErrorString = (error: unknown): string =>
  error instanceof Error ? `${error.name}: ${error.message}` : String(error)

// JsMsg を ReceivedMessage に変換して processMessage を実行する
// 成功なら ack、失敗でリトライ上限なら DLQ → ack、それ以外は nack
// デコード失敗など processMessage の外でエラーが起きた場合は即 nack する
export const handleMsg = (
  msg: JsMsg,
  processMessage: (msg: ReceivedMessage) => Effect.Effect<void, unknown>,
  dlq: DlqPublisher['Type'],
  maxAttempts: number,
): Effect.Effect<void, never> =>
  pipe(
    Effect.gen(function* () {
      const received = yield* decodeJsMsg(msg)

      yield* pipe(
        processMessage(received),
        Effect.flatMap(() => Effect.sync(() => msg.ack())),
        Effect.catchAll((error) =>
          pipe(
            received.attempts >= maxAttempts,
            Effect.if({
              onFalse: () => Effect.sync(() => msg.nak()),
              onTrue: () =>
                pipe(
                  dlq.publish({
                    event: {
                      eventId: received.eventId,
                      eventType: received.eventType,
                      streamId: received.streamId,
                      payload: received.body,
                      metadata: received.metadata,
                      occurredAt: received.occurredAt,
                      streamVersion: received.streamVersion,
                    },
                    error: toErrorString(error),
                    attempts: received.attempts,
                    receivedAt: received.receivedAt.toISOString(),
                  }),
                  Effect.flatMap(() => Effect.sync(() => msg.ack())),
                ),
            }),
          ),
        ),
      )
    }),
    Effect.catchAll((error) =>
      Effect.gen(function* () {
        yield* Console.warn(`worker-pull process error: ${toErrorString(error)}`)
        yield* Effect.sync(() => msg.nak())
      }),
    ),
  )

export const runConsumer = (
  processMessage: (msg: ReceivedMessage) => Effect.Effect<void, unknown>,
  dlq: DlqPublisher['Type'],
): Effect.Effect<void, ConfigError.ConfigError | UnknownException> =>
  Effect.gen(function* () {
    const maxAttempts = yield* Config.number('MAX_ATTEMPTS').pipe(Config.withDefault(DEFAULT_MAX_ATTEMPTS))
    const url = yield* NatsConfig.url
    const stream = yield* NatsConfig.stream
    const durable = yield* NatsConfig.consumer

    yield* pipe(
      Stream.acquireRelease(
        Effect.tryPromise(() => connect({ servers: url })),
        (nc: NatsConnection) => Effect.tryPromise((): Promise<void> => nc.drain()).pipe(Effect.ignoreLogged),
      ),
      Stream.flatMap((nc) => openMessageStream(nc, stream, durable)),
      Stream.runForEach((msg) => handleMsg(msg, processMessage, dlq, maxAttempts)),
    )
  })
