import { Effect, Layer } from 'effect'
import { describe, expect, it } from 'vitest'
import {
  AggregateNotFoundError,
  ConcurrencyError,
  type DomainEvent,
} from '@cqrs-micro/core'
import { AggregateRepository } from '@cqrs-micro/db'
import { EventStore } from '@cqrs-micro/db'
import { executeCreate, executeUpdate, loadOrInit } from './command-handler.js'

const makeDomainEvent = (overrides: Partial<DomainEvent> = {}): DomainEvent => ({
  eventId: 'evt-1',
  eventType: 'TestEvent',
  streamId: 'Test-1',
  payload: { _tag: 'TestEvent' },
  metadata: {},
  occurredAt: new Date(),
  ...overrides,
})

const makeEventStoreMock = (opts: {
  appendResult?: { newVersion: number }
  appendError?: ConcurrencyError
} = {}) =>
  Layer.succeed(EventStore, {
    appendToStream: (_streamId, _events, _expectedVersion) =>
      opts.appendError
        ? Effect.fail(opts.appendError)
        : Effect.succeed(opts.appendResult ?? { newVersion: 1 }),
    readStream: (_streamId) => Effect.succeed([]),
  })

const makeRepoMock = (opts: {
  loadResult?: { state: unknown; version: number }
  loadError?: AggregateNotFoundError
  saveResult?: { newVersion: number }
} = {}) =>
  Layer.succeed(AggregateRepository, {
    load: (_streamId: any, _initialState: any, _evolve: any) =>
      opts.loadError
        ? Effect.fail(opts.loadError)
        : Effect.succeed(opts.loadResult ?? { state: { status: 'Draft' }, version: 1 }) as any,
    save: (_streamId, _events, _expectedVersion) =>
      Effect.succeed(opts.saveResult ?? { newVersion: 2 }),
  })

describe('executeCreate', () => {
  it('decide でイベントを生成し、EventStore に保存して 201 を返す', async () => {
    const layer = makeEventStoreMock({ appendResult: { newVersion: 1 } })

    const result = await Effect.runPromise(
      executeCreate({
        streamId: 'Order-1',
        decide: () => Effect.succeed([{ _tag: 'OrderCreated' as const }]),
        command: {},
        initialState: { status: 'Initial' },
      }).pipe(Effect.provide(layer)),
    )

    expect(result.status).toBe(201)
    expect(result.streamId).toBe('Order-1')
    expect(result.version).toBe(1)
  })

  it('decide が失敗したらエラーが伝播する', async () => {
    const layer = makeEventStoreMock()

    const exit = await Effect.runPromiseExit(
      executeCreate({
        streamId: 'Order-1',
        decide: () => Effect.fail(new Error('decide failed')),
        command: {},
        initialState: { status: 'Initial' },
      }).pipe(Effect.provide(layer)),
    )

    expect(exit._tag).toBe('Failure')
  })
})

describe('executeUpdate', () => {
  it('正常に更新して結果を返す', async () => {
    const layer = Layer.mergeAll(
      makeRepoMock({ loadResult: { state: { status: 'Draft' }, version: 3 }, saveResult: { newVersion: 4 } }),
      makeEventStoreMock(),
    )

    const result = await Effect.runPromise(
      executeUpdate({
        streamId: 'Order-1',
        ifMatchVersion: 3,
        decide: () => Effect.succeed([{ _tag: 'OrderConfirmed' as const }]),
        command: {},
        initialState: { status: 'Initial' },
        evolve: (s, _e) => s,
      }).pipe(Effect.provide(layer)),
    )

    expect(result.status).toBe(201)
    expect(result.streamId).toBe('Order-1')
    expect(result.version).toBe(4)
  })

  it('If-Match バージョンが不一致なら PreconditionFailedError', async () => {
    const layer = Layer.mergeAll(
      makeRepoMock({ loadResult: { state: { status: 'Draft' }, version: 5 } }),
      makeEventStoreMock(),
    )

    const exit = await Effect.runPromiseExit(
      executeUpdate({
        streamId: 'Order-1',
        ifMatchVersion: 3,
        decide: () => Effect.succeed([{ _tag: 'OrderConfirmed' as const }]),
        command: {},
        initialState: { status: 'Initial' },
        evolve: (s, _e) => s,
      }).pipe(Effect.provide(layer)),
    )

    expect(exit._tag).toBe('Failure')
  })
})

describe('loadOrInit', () => {
  it('集約が存在すれば load した状態を返す', async () => {
    const layer = Layer.mergeAll(
      makeRepoMock({ loadResult: { state: { qty: 10 }, version: 2 } }),
      makeEventStoreMock(),
    )

    const result = await Effect.runPromise(
      loadOrInit('Inv-1', { qty: 0 }, (s: any, _e: any) => s).pipe(Effect.provide(layer)),
    )

    expect(result.state).toEqual({ qty: 10 })
    expect(result.version).toBe(2)
  })

  it('集約が存在しなければ初期状態 + version 0 を返す', async () => {
    const layer = Layer.mergeAll(
      makeRepoMock({ loadError: new AggregateNotFoundError({ streamId: 'Inv-1' }) }),
      makeEventStoreMock(),
    )

    const result = await Effect.runPromise(
      loadOrInit('Inv-1', { qty: 0 }, (s: any, _e: any) => s).pipe(Effect.provide(layer)),
    )

    expect(result.state).toEqual({ qty: 0 })
    expect(result.version).toBe(0)
  })
})
