import { Layer } from 'effect'
import { MessageSource } from '../../message-source.js'
import { runConsumer } from './consumer.js'

export { DlqPublisher, NatsDlqLive } from './dlq.js'

export const NatsMessageSourceLive: Layer.Layer<MessageSource, unknown, never> = Layer.succeed(MessageSource, {
  run: runConsumer,
})
