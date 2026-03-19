import type { DlqPayload } from '@cqrs-micro/messaging'
import { DlqPublisher } from '@cqrs-micro/messaging'
import { Effect } from 'effect'

export const consoleDlq: DlqPublisher['Type'] = {
  publish: (payload: DlqPayload): Effect.Effect<void> => Effect.logWarning('DLQ', { payload }),
}
