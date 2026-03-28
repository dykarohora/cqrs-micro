import { AggregateNotFoundError, ConcurrencyError, OrderErrors } from '@cqrs-micro/core'
import { describe, expect, it } from 'vitest'
import { CommandTimeoutError, PreconditionFailedError } from '../command-handler.js'
import { handleError } from './error-handler.js'
import { InvalidIfMatchError, VersionRequiredError } from './version.js'

const runResponse = handleError

describe('handleError', () => {
  it('AggregateNotFoundError → 404', () => {
    const res = runResponse(new AggregateNotFoundError({ streamId: 'Order-1' }))
    expect(res.status).toBe(404)
  })

  it('ConcurrencyError → 409', () => {
    const res = runResponse(new ConcurrencyError({ streamId: 'Order-1', expectedVersion: 1, actualVersion: 2 }))
    expect(res.status).toBe(409)
  })

  it('VersionRequiredError → 428', () => {
    const res = runResponse(new VersionRequiredError())
    expect(res.status).toBe(428)
  })

  it('ドメインビジネスルールエラー → 400', () => {
    const res = runResponse(new OrderErrors.OrderNotDraftError({ status: 'Confirmed', action: 'addLine' }))
    expect(res.status).toBe(400)
  })

  it('InvalidIfMatchError → 400', () => {
    const res = runResponse(new InvalidIfMatchError())
    expect(res.status).toBe(400)
  })

  it('PreconditionFailedError → 409', () => {
    const res = runResponse(new PreconditionFailedError({ expected: 1, actual: 2 }))
    expect(res.status).toBe(409)
  })

  it('CommandTimeoutError → 503', () => {
    const res = runResponse(new CommandTimeoutError())
    expect(res.status).toBe(503)
  })

  it('不明なエラー → 500', () => {
    const res = runResponse(new Error('unexpected'))
    expect(res.status).toBe(500)
  })
})
