import { Effect } from 'effect'
import * as HttpServerResponse from '@effect/platform/HttpServerResponse'
import type { VersionRequiredError } from './version.js'

const errorTag = (e: unknown): string | undefined =>
  typeof e === 'object' && e !== null && '_tag' in e ? (e as { _tag: string })._tag : undefined

const errorMessage = (e: unknown): string => {
  if (typeof e === 'object' && e !== null && 'message' in e) return String((e as { message: string }).message)
  return 'Internal Server Error'
}

const businessRuleErrors = new Set([
  'OrderNotDraftError',
  'OrderNotConfirmedError',
  'OrderNotCancellableError',
  'NoLinesError',
  'OrderAlreadyCreatedError',
  'InvoiceNotIssuedError',
  'PaymentAmountMismatchError',
  'InvoiceAlreadyIssuedError',
  'InsufficientStockError',
  'ReleaseExceedsReservedError',
  'ShipExceedsReservedError',
  'InvalidStateTransitionError',
  'BusinessRuleViolationError',
])

export const toHttpResponse = (error: unknown) => {
  const tag = errorTag(error)

  if (tag === 'ParseError') {
    return HttpServerResponse.json({ error: errorMessage(error) }, { status: 400 })
  }
  if (tag === 'InvalidIfMatchError') {
    return HttpServerResponse.json({ error: 'Invalid If-Match header format' }, { status: 400 })
  }
  if (tag === 'AggregateNotFoundError') {
    return HttpServerResponse.json({ error: 'Not Found' }, { status: 404 })
  }
  if (tag === 'ConcurrencyError') {
    return HttpServerResponse.json({ error: 'Conflict', details: errorMessage(error) }, { status: 409 })
  }
  if (tag === 'VersionRequiredError') {
    return HttpServerResponse.json(
      { error: 'If-Match header is required for update operations' },
      { status: 428 },
    )
  }
  if (tag === 'PreconditionFailedError') {
    return HttpServerResponse.json(
      { error: 'Version mismatch' },
      { status: 409 },
    )
  }
  if (tag && businessRuleErrors.has(tag)) {
    return HttpServerResponse.json({ error: tag, details: errorMessage(error) }, { status: 400 })
  }

  return HttpServerResponse.json({ error: 'Internal Server Error' }, { status: 500 })
}

export const handleError = (error: unknown) =>
  Effect.flatMap(
    Effect.succeed(error),
    (e) => toHttpResponse(e),
  )
