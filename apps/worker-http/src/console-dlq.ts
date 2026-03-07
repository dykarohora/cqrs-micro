import type { DlqPayload, DlqPublisher } from '@cqrs-micro/messaging'
import { Effect } from 'effect'

export const consoleDlq: DlqPublisher = {
  publish: (payload: DlqPayload): Effect.Effect<void> => Effect.logWarning('DLQ', { payload }),
}
