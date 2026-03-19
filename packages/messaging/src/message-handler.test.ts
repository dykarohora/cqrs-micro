import { Effect } from 'effect'
import { describe, expect, it } from 'vitest'
import { selectProjector } from './message-handler.js'
import type { Projector } from '@cqrs-micro/db'

describe('selectProjector', () => {
  const projectorA = {
    eventTypes: ['OrderCreated'],
    apply: () => Effect.void,
  } as Projector

  const projectorB = {
    eventTypes: ['InvoiceIssued'],
    apply: () => Effect.void,
  } as Projector

  it('eventType から projector を選べる', () => {
    const found = selectProjector([projectorA, projectorB], 'InvoiceIssued')
    expect(found).toBe(projectorB)
  })

  it('該当 projector がなければ undefined を返す', () => {
    const found = selectProjector([projectorA], 'StockShipped')
    expect(found).toBeUndefined()
  })
})
