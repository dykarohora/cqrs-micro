import type { DomainEvent } from '@cqrs-micro/core'
import { Context, type Effect } from 'effect'

export interface DlqPayload {
  readonly event: DomainEvent<unknown> & { readonly streamVersion: number }
  readonly error: string
  readonly attempts: number
  readonly receivedAt: string
}

export class DlqPublisher extends Context.Tag('messaging/DlqPublisher')<
  DlqPublisher,
  { readonly publish: (payload: DlqPayload) => Effect.Effect<void> }
>() {}

