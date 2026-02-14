import { Data } from 'effect'

export class AggregateNotFoundError extends Data.TaggedError('AggregateNotFoundError')<{
  readonly streamId: string
}> {}

export class ConcurrencyError extends Data.TaggedError('ConcurrencyError')<{
  readonly streamId: string
  readonly expectedVersion: number
  readonly actualVersion: number
}> {}

export class InvalidStateTransitionError extends Data.TaggedError('InvalidStateTransitionError')<{
  readonly aggregate: string
  readonly currentState: string
  readonly attemptedAction: string
}> {}

export class BusinessRuleViolationError extends Data.TaggedError('BusinessRuleViolationError')<{
  readonly message: string
}> {}

export type DomainError =
  | AggregateNotFoundError
  | ConcurrencyError
  | InvalidStateTransitionError
  | BusinessRuleViolationError
