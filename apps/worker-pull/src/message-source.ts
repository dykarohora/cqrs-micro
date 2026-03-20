import type { ReceivedMessage } from '@cqrs-micro/read-model'
import { Context, type Effect } from 'effect'
import type { DlqPublisher } from './transports/nats/dlq.js'

export class MessageSource extends Context.Tag('worker-pull/MessageSource')<
  MessageSource,
  {
    readonly run: (
      processMessage: (msg: ReceivedMessage) => Effect.Effect<void, unknown>,
    ) => Effect.Effect<void, unknown, DlqPublisher>
  }
>() {}
