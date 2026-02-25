import { Data } from 'effect'

/** 利用可能在庫を超える引当要求時のエラー。 */
export class InsufficientStockError extends Data.TaggedError('InsufficientStockError')<{
  readonly available: number
  readonly requested: number
}> {}

/** 引当済み数量を超える解除要求時のエラー。 */
export class ReleaseExceedsReservedError extends Data.TaggedError('ReleaseExceedsReservedError')<{
  readonly reserved: number
  readonly requested: number
}> {}

/** 引当済み数量を超える出庫要求時のエラー。 */
export class ShipExceedsReservedError extends Data.TaggedError('ShipExceedsReservedError')<{
  readonly reserved: number
  readonly requested: number
}> {}
