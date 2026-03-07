import type { DomainEvent } from '@cqrs-micro/core'
import type { Effect } from 'effect'

export interface DlqPayload {
  readonly event: DomainEvent<unknown> & { readonly streamVersion: number }
  readonly error: string
  readonly attempts: number
  readonly receivedAt: string
}

export interface DlqPublisher {
  readonly publish: (payload: DlqPayload) => Effect.Effect<void>
}

