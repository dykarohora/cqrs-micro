import { Data } from 'effect'

/** Draft 以外の状態で Draft 限定操作を実行したときのエラー。 */
export class OrderNotDraftError extends Data.TaggedError('OrderNotDraftError')<{
  readonly status: string
  readonly action: string
}> {}

/** Confirmed 以外の状態で出荷を実行したときのエラー。 */
export class OrderNotConfirmedError extends Data.TaggedError('OrderNotConfirmedError')<{
  readonly status: string
}> {}

/** 取消可能でない状態で取消を実行したときのエラー。 */
export class OrderNotCancellableError extends Data.TaggedError('OrderNotCancellableError')<{
  readonly status: string
}> {}

/** 明細なしで確定を試みたときのエラー。 */
export class NoLinesError extends Data.TaggedError('NoLinesError')<{
  readonly message?: string
}> {}

/** 既存注文に対して再作成を試みたときのエラー。 */
export class OrderAlreadyCreatedError extends Data.TaggedError('OrderAlreadyCreatedError')<{
  readonly orderId: string
}> {}

/** 注文集約で発生しうるドメインエラーの直和型。 */
export type OrderError =
  | OrderNotDraftError
  | OrderNotConfirmedError
  | OrderNotCancellableError
  | NoLinesError
  | OrderAlreadyCreatedError
