import { Data } from 'effect'

/** 指定ストリームに集約が存在しないときのエラー。 */
export class AggregateNotFoundError extends Data.TaggedError('AggregateNotFoundError')<{
  readonly streamId: string
}> {}

/** 期待バージョンと実際のバージョンが不一致のときのエラー。 */
export class ConcurrencyError extends Data.TaggedError('ConcurrencyError')<{
  readonly streamId: string
  readonly expectedVersion: number
  readonly actualVersion: number
}> {}

/** 集約状態に対して不正な遷移を試みたときのエラー。 */
export class InvalidStateTransitionError extends Data.TaggedError('InvalidStateTransitionError')<{
  readonly aggregate: string
  readonly currentState: string
  readonly attemptedAction: string
}> {}

/** 業務ルール違反を表す汎用エラー。 */
export class BusinessRuleViolationError extends Data.TaggedError('BusinessRuleViolationError')<{
  readonly message: string
}> {}

/** 共有ドメインエラーの直和型。 */
export type DomainError =
  | AggregateNotFoundError
  | ConcurrencyError
  | InvalidStateTransitionError
  | BusinessRuleViolationError
