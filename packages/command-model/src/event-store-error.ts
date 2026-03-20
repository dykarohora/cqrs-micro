import { Data } from 'effect'

export class EventStoreError extends Data.TaggedError('EventStoreError')<{
  readonly originalError: Error
}> {
  get message(): string {
    return this.originalError.message
  }
}
