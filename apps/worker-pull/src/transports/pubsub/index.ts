import { Layer } from 'effect'
import { MessageSourceService } from '../../message-source.js'
import { runPubSubConsumer } from './consumer.js'

export const PubSubMessageSourceLive: Layer.Layer<MessageSourceService, never, never> = Layer.succeed(
  MessageSourceService,
  {
    run: runPubSubConsumer,
  },
)
