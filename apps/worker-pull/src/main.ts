import {
  AckPolicy,
  JSONCodec,
  connect,
  consumerOpts,
  createInbox,
  type JsMsg,
} from 'nats'
import {
  PgClientLive,
  inventoryProjector,
  invoiceProjector,
  orderProjector,
} from '@cqrs-micro/db'
import {
  createSqlProjectionApplier,
  handleMessage,
  type DlqPublisher,
  type ReceivedMessage,
} from '@cqrs-micro/messaging'
import { Effect } from 'effect'

type JetStreamEnvelope = {
  readonly eventId: string
  readonly streamId: string
  readonly streamVersion: number
  readonly eventType: string
  readonly occurredAt?: string
  readonly payload: unknown
  readonly metadata?: Record<string, unknown>
}

const jsonCodec = JSONCodec<JetStreamEnvelope>()
const projectors = [orderProjector, invoiceProjector, inventoryProjector] as const
const applier = createSqlProjectionApplier(projectors)

const dlq: DlqPublisher = {
  publish: (payload) =>
    Effect.logWarning(
      JSON.stringify({
        type: 'dlq',
        ...payload,
      }),
    ),
}

const natsUrl = process.env.NATS_URL ?? 'nats://127.0.0.1:4222'
const stream = process.env.NATS_STREAM ?? 'CQRS_EVENTS'
const subject = process.env.NATS_SUBJECT ?? 'cqrs.events'
const durable = process.env.NATS_CONSUMER ?? 'cqrs-worker-pull'
const parsedMaxAttempts = Number(process.env.MAX_ATTEMPTS ?? 10)
const maxAttempts = Number.isFinite(parsedMaxAttempts) && parsedMaxAttempts > 0 ? parsedMaxAttempts : 10

const processMessage = async (msg: JsMsg): Promise<void> => {
    let envelope: JetStreamEnvelope
    try {
      envelope = jsonCodec.decode(msg.data)
    } catch (error) {
      console.warn(`worker-pull decode error: ${error instanceof Error ? error.message : String(error)}`)
      // Poison message: stop redelivery for malformed payload.
      msg.term()
      return
    }

    const receivedMessage: ReceivedMessage = {
      body: envelope.payload,
      eventId: envelope.eventId,
      streamId: envelope.streamId,
      streamVersion: envelope.streamVersion,
      eventType: envelope.eventType,
      occurredAt: envelope.occurredAt ? new Date(envelope.occurredAt) : new Date(),
      attempts: msg.info.redeliveryCount + 1,
      receivedAt: new Date(),
      ack: () =>
        Effect.sync(() => {
          msg.ack()
        }),
      nack: () =>
        Effect.sync(() => {
          msg.nak()
        }),
    }
    if (envelope.metadata && typeof envelope.metadata === 'object') {
      ;(receivedMessage as { metadata: unknown }).metadata = envelope.metadata
    }

    const result = await Effect.runPromise(
      handleMessage(
        {
          applier,
          dlq,
          maxAttempts,
        },
        receivedMessage,
      ).pipe(Effect.provide(PgClientLive)),
    )

  return result
}

const main = async () => {
  const nc = await connect({ servers: natsUrl })
  const jsm = await nc.jetstreamManager()

  await jsm.streams
    .add({
      name: stream,
      subjects: [subject],
    })
    .catch((error) => {
      console.warn(`worker-pull stream ensure warning: ${String(error)}`)
    })

  await jsm.consumers
    .add(stream, {
      durable_name: durable,
      ack_policy: AckPolicy.Explicit,
      filter_subject: subject,
    })
    .catch((error) => {
      console.warn(`worker-pull consumer ensure warning: ${String(error)}`)
    })

  const js = nc.jetstream()
  const opts = consumerOpts()
  opts.durable(durable)
  opts.deliverTo(createInbox())
  opts.manualAck()

  const sub = await js.subscribe(subject, opts)
  for await (const msg of sub) {
    try {
      await processMessage(msg)
    } catch (error) {
      console.warn(
        `worker-pull process error: ${error instanceof Error ? error.message : String(error)}`,
      )
      msg.nak()
    }
  }
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
