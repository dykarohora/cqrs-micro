import type { NatsConnection } from 'nats'
import type { DlqPublisher } from '@cqrs-micro/messaging'
import { Effect } from 'effect'

export const createNatsDlq = (nc: NatsConnection, subject = 'dlq.projections'): DlqPublisher => ({
  publish: (payload: any) : any =>
    Effect.sync(() : any => {
      nc.publish(subject, new TextEncoder().encode(JSON.stringify(payload)))
    }),
})
