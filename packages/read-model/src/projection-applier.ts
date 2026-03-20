import { Context, Data, Effect } from 'effect'
import type { ReceivedMessage } from './received-message.js'

export class ProjectionApplierError extends Data.TaggedError('ProjectionApplierError')<{
  readonly originalError: unknown
}> {
  get message(): string {
    return this.originalError instanceof Error
      ? this.originalError.message
      : String(this.originalError)
  }
}

export class ProjectionOrderError extends Data.TaggedError('ProjectionOrderError')<{
  readonly streamId: string
  readonly expectedVersion: number
  readonly actualVersion: number
}> {
  get message(): string {
    return `Out-of-order event for ${this.streamId}: expected=${this.expectedVersion}, actual=${this.actualVersion}`
  }
}

export interface ProjectionApplierService {
  readonly apply: (
    message: ReceivedMessage,
  ) => Effect.Effect<void, ProjectionApplierError | ProjectionOrderError>
}

export class ProjectionApplier extends Context.Tag('ProjectionApplier')<
  ProjectionApplier,
  ProjectionApplierService
>() {}
