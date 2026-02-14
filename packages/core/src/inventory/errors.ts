import { Data } from 'effect'

export class InsufficientStockError extends Data.TaggedError('InsufficientStockError')<{
  readonly available: number
  readonly requested: number
}> {}

export class ReleaseExceedsReservedError extends Data.TaggedError('ReleaseExceedsReservedError')<{
  readonly reserved: number
  readonly requested: number
}> {}

export class ShipExceedsReservedError extends Data.TaggedError('ShipExceedsReservedError')<{
  readonly reserved: number
  readonly requested: number
}> {}
