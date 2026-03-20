import type { ReceivedMessage } from '@cqrs-micro/read-model'
import { PubSub, type Message } from '@google-cloud/pubsub'
import { Config, type ConfigError, Effect, pipe, Stream } from 'effect'
import { UnknownException } from 'effect/Cause'
import type { DlqPublisher } from '../nats/dlq.js'

export const PubSubConfig = {
  projectId: Config.string('PUBSUB_PROJECT_ID'),
  subscriptionName: Config.string('PUBSUB_SUBSCRIPTION').pipe(Config.withDefault('cqrs-events-sub')),
}

const toReceivedMessage = (message: Message): Effect.Effect<ReceivedMessage, UnknownException> =>
  Effect.try({
    try: () => {
      const decoded = message.data.toString('utf8')
      const event = JSON.parse(decoded) as Record<string, unknown>

      const asString = (v: unknown): string | undefined => (typeof v === 'string' && v.length > 0 ? v : undefined)
      const asNumber = (v: unknown): number | undefined =>
        typeof v === 'number' && Number.isFinite(v) ? v : undefined

      const eventId = asString(event.eventId) ?? message.id
      const streamId = asString(event.streamId)
      const eventType = asString(event.eventType)
      const streamVersion = asNumber(event.streamVersion)
      const payload = event.payload

      if (!eventId || !streamId || !eventType || streamVersion === undefined || payload === undefined) {
        throw new Error('eventId, streamId, streamVersion, eventType, payload are required')
      }

      const occurredAt = asString(event.occurredAt) ? new Date(event.occurredAt as string) : new Date()
      const metadata =
        typeof event.metadata === 'object' && event.metadata !== null
          ? (event.metadata as Record<string, unknown>)
          : undefined

      return {
        body: payload,
        eventId,
        streamId,
        streamVersion,
        eventType,
        occurredAt,
        // Pub/Sub の deliveryAttempt は 1 始まり（未設定時は 1 扱い）
        attempts: message.deliveryAttempt ?? 1,
        receivedAt: new Date(),
        ...(metadata ? { metadata } : {}),
      } satisfies ReceivedMessage
    },
    catch: (e) => new UnknownException(e),
  })

// Pub/Sub Streaming Pull を Effect Stream に変換する
// acquireRelease で subscription のライフサイクルを Stream に閉じ込める
const openMessageStream = (
  projectId: string,
  subscriptionName: string,
): Stream.Stream<Message, UnknownException> =>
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
        Effect.flatMap(() => Effect.sync(() => { message.ack() })),
        Effect.catchAll((error) => {
          if (received.attempts >= maxAttempts) {
            // dead-letter topic の設定があれば Pub/Sub 側で DLQ 転送される
            console.warn(
              `[pubsub] max attempts reached, acking to drop: eventId=${received.eventId} error=${toErrorString(error)}`,
            )
            return Effect.sync(() => { message.ack() })
          }
          return Effect.sync(() => { message.nack() })
        }),
      )
    ),
    Effect.catchAll((error) =>
      Effect.sync(() => {
        console.warn(`[pubsub] decode error: ${toErrorString(error)}`)
        message.nack()
      }),
    ),
  )

export const runPubSubConsumer = (
  processMessage: (msg: ReceivedMessage) => Effect.Effect<void, unknown>,
): Effect.Effect<void, ConfigError.ConfigError | UnknownException, DlqPublisher> =>
  Effect.gen(function* () {
    const maxAttempts = yield* Config.number('MAX_ATTEMPTS').pipe(Config.withDefault(DEFAULT_MAX_ATTEMPTS))
    const projectId = yield* PubSubConfig.projectId
    const subscriptionName = yield* PubSubConfig.subscriptionName

    yield* pipe(
      openMessageStream(projectId, subscriptionName),
      Stream.mapEffect((msg) => handleMsg(msg, processMessage, maxAttempts)),
      Stream.runDrain,
    )
  })
