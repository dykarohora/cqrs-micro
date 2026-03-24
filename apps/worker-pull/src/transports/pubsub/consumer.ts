import type { ReceivedMessage } from '@cqrs-micro/read-model'
import { type Message, PubSub } from '@google-cloud/pubsub'
import { Config, type ConfigError, Effect, pipe, Stream } from 'effect'
import { UnknownException } from 'effect/Cause'
import { UnsupportedMessageFormatError } from '../unsupported-message-format-error.js'

export const PubSubConfig = {
  projectId: Config.string('PUBSUB_PROJECT_ID'),
  subscriptionName: Config.string('PUBSUB_SUBSCRIPTION').pipe(Config.withDefault('cqrs-events-sub')),
}

const toReceivedMessage = (message: Message): Effect.Effect<ReceivedMessage, UnsupportedMessageFormatError> =>
  Effect.try({
    try: () => {
      const decoded = message.data.toString('utf8')
      return JSON.parse(decoded) as Record<string, unknown>
    },
    catch: (e) => new UnsupportedMessageFormatError({ reason: `JSON parse failed: ${String(e)}` }),
  }).pipe(
    Effect.flatMap((event) => {
      const asString = (v: unknown): string | undefined => (typeof v === 'string' && v.length > 0 ? v : undefined)
      const asNumber = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)

      const eventId = asString(event.eventId) ?? message.id
      const streamId = asString(event.streamId)
      const eventType = asString(event.eventType)
      const streamVersion = asNumber(event.streamVersion)
      const payload = event.payload

      if (!eventId || !streamId || !eventType || streamVersion === undefined || payload === undefined) {
        return Effect.fail(
          new UnsupportedMessageFormatError({
            reason: 'eventId, streamId, streamVersion, eventType, payload are required',
          }),
        )
      }

      const occurredAt = asString(event.occurredAt) ? new Date(event.occurredAt as string) : new Date()
      const metadata =
        typeof event.metadata === 'object' && event.metadata !== null
          ? (event.metadata as Record<string, unknown>)
          : undefined

      return Effect.succeed({
        body: payload,
        eventId,
        streamId,
        streamVersion,
        eventType,
        occurredAt,
        attempts: message.deliveryAttempt ?? 1,
        receivedAt: new Date(),
        ...(metadata ? { metadata } : {}),
      } satisfies ReceivedMessage)
    }),
  )

// Pub/Sub Streaming Pull を Effect Stream に変換する
// acquireRelease で subscription のライフサイクルを Stream に閉じ込める
const openMessageStream = (projectId: string, subscriptionName: string): Stream.Stream<Message, UnknownException> =>
  pipe(
    Stream.acquireRelease(
      Effect.sync(() => new PubSub({ projectId }).subscription(subscriptionName)),
      (sub) => Effect.promise(() => sub.close()).pipe(Effect.ignoreLogged),
    ),
    Stream.flatMap((sub) =>
      Stream.async<Message, UnknownException>((emit) => {
        sub.on('message', (msg: Message) => emit.single(msg))
        sub.on('error', (err: Error) => emit.fail(new UnknownException(err)))
      }),
    ),
  )

const DEFAULT_MAX_ATTEMPTS = 10

const toErrorString = (error: unknown): string =>
  error instanceof Error ? `${error.name}: ${error.message}` : String(error)

// Message を ReceivedMessage に変換して processMessage を実行する
// 成功なら ack、失敗でリトライ上限なら ack（Pub/Sub の dead-letter topic に委ねる）、それ以外は nack
const handleMsg = (
  message: Message,
  processMessage: (msg: ReceivedMessage) => Effect.Effect<void, unknown>,
  maxAttempts: number,
): Effect.Effect<void, never> =>
  toReceivedMessage(message).pipe(
    Effect.flatMap((received) =>
      processMessage(received).pipe(
        Effect.flatMap(() =>
          Effect.sync(() => {
            message.ack()
          }),
        ),
        Effect.catchAll((error) => {
          if (received.attempts >= maxAttempts) {
            // dead-letter topic の設定があれば Pub/Sub 側で DLQ 転送される
            console.warn(
              `[pubsub] max attempts reached, acking to drop: eventId=${received.eventId} error=${toErrorString(error)}`,
            )
            return Effect.sync(() => {
              message.ack()
            })
          }
          return Effect.sync(() => {
            message.nack()
          })
        }),
      ),
    ),
    Effect.catchAll((error) =>
      Effect.sync(() => {
        console.warn(`[pubsub] unsupported message format: ${toErrorString(error)}`)
        message.nack()
      }),
    ),
  )

export const runPubSubConsumer = (
  processMessage: (msg: ReceivedMessage) => Effect.Effect<void, unknown>,
): Effect.Effect<void, ConfigError.ConfigError | UnknownException> =>
  Effect.gen(function* () {
    const maxAttempts = yield* Config.number('MAX_ATTEMPTS').pipe(Config.withDefault(DEFAULT_MAX_ATTEMPTS))
    const projectId = yield* PubSubConfig.projectId
    const subscriptionName = yield* PubSubConfig.subscriptionName

    yield* pipe(
      openMessageStream(projectId, subscriptionName),
      Stream.runForEach((msg) => handleMsg(msg, processMessage, maxAttempts)),
    )
  })
