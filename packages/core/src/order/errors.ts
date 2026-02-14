import { Data } from 'effect'

export class OrderNotDraftError extends Data.TaggedError('OrderNotDraftError')<{
  readonly status: string
  readonly action: string
}> {}

export class OrderNotConfirmedError extends Data.TaggedError('OrderNotConfirmedError')<{
  readonly status: string
}> {}

export class OrderNotCancellableError extends Data.TaggedError('OrderNotCancellableError')<{
  readonly status: string
}> {}

export class NoLinesError extends Data.TaggedError('NoLinesError')<{
  readonly message?: string
}> {}

export class OrderAlreadyCreatedError extends Data.TaggedError('OrderAlreadyCreatedError')<{
  readonly orderId: string
}> {}

export type OrderError =
  | OrderNotDraftError
  | OrderNotConfirmedError
  | OrderNotCancellableError
  | NoLinesError
  | OrderAlreadyCreatedError
