import type { DlqPublisher } from '@cqrs-micro/messaging'
import { Effect } from 'effect'

export const consoleDlq: DlqPublisher = {
  publish: (payload: any): Effect.Effect<void> => Effect.logWarning('DLQ', { payload }),
}
