import { Effect, Layer } from 'effect'
import { MessageSourceService } from '../../message-source.js'
import { runConsumer } from './consumer.js'
import { DlqPublisher, NatsDlqLive } from './dlq.js'

export { DlqPublisher, NatsDlqLive }

export const NatsMessageSourceLive: Layer.Layer<MessageSourceService, never, DlqPublisher> = Layer.effect(
  MessageSourceService,
  Effect.gen(function* () {
    const dlq = yield* DlqPublisher
    return {
      run: (processMessage) => runConsumer(processMessage, dlq),
    }
  }),
)

export const NatsMessageSourceWithDlqLive = NatsMessageSourceLive.pipe(Layer.provide(NatsDlqLive))
