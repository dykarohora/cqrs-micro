import { Layer } from 'effect'
import { MessageSource } from '../../message-source.js'
import { runPubSubConsumer } from './consumer.js'

export const PubSubMessageSourceLive: Layer.Layer<MessageSource, unknown, never> = Layer.succeed(MessageSource, {
  run: runPubSubConsumer,
})
