import type { Effect } from 'effect'
import type { SqlClient } from '@effect/sql'
import type { SqlError } from '@effect/sql/SqlError'
import type { DomainEvent } from '@cqrs-micro/core'

export interface Projector {
  readonly eventTypes: readonly string[]
  readonly apply: (event: DomainEvent<unknown>) => Effect.Effect<void, SqlError, SqlClient.SqlClient>
}
