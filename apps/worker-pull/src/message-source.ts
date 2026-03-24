import type { ReceivedMessage } from '@cqrs-micro/read-model'
import { Context, type Effect } from 'effect'

export class MessageSourceService extends Context.Tag('worker-pull/MessageSource')<
  MessageSourceService,
  {
    readonly run: (
      processMessage: (msg: ReceivedMessage) => Effect.Effect<void, unknown>,
    ) => Effect.Effect<void, unknown>
  }
>() {}
