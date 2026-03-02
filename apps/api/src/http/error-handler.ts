import { Effect } from 'effect'
import * as HttpServerResponse from '@effect/platform/HttpServerResponse'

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

export const toHttpResponse = (error: unknown): HttpServerResponse.HttpServerResponse => {
  const tag = errorTag(error)

  if (tag === 'ParseError') {
    return HttpServerResponse.unsafeJson({ error: errorMessage(error) }, { status: 400 })
  }
  if (tag === 'InvalidIfMatchError') {
    return HttpServerResponse.unsafeJson({ error: 'Invalid If-Match header format' }, { status: 400 })
  }
  if (tag === 'AggregateNotFoundError') {
    return HttpServerResponse.unsafeJson({ error: 'Not Found' }, { status: 404 })
  }
  if (tag === 'ConcurrencyError') {
    return HttpServerResponse.unsafeJson({ error: 'Conflict', details: errorMessage(error) }, { status: 409 })
  }
  if (tag === 'VersionRequiredError') {
    return HttpServerResponse.unsafeJson(
      { error: 'If-Match header is required for update operations' },
      { status: 428 },
    )
  }
  if (tag === 'PreconditionFailedError') {
    return HttpServerResponse.unsafeJson(
      { error: 'Version mismatch' },
      { status: 409 },
    )
  }
  if (tag && businessRuleErrors.has(tag)) {
    return HttpServerResponse.unsafeJson({ error: tag, details: errorMessage(error) }, { status: 400 })
  }

  return HttpServerResponse.unsafeJson({ error: 'Internal Server Error' }, { status: 500 })
}

export const handleError = (error: unknown): HttpServerResponse.HttpServerResponse => toHttpResponse(error)
