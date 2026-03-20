import { Effect, Exit, Layer } from 'effect'
import { describe, expect, it } from 'vitest'
import { AggregateNotFoundError } from '@cqrs-micro/core'
import { AggregateRepository } from '@cqrs-micro/command-model'
import { executeCreate, executeUpdate, executeUpsert, loadOrInit } from './command-handler.js'
import { PreconditionFailedError } from './command-handler.js'

const makeRepoMock = (opts: {
  loadVersion?: number
  loadError?: AggregateNotFoundError
  saveResult?: { newVersion: number }
} = {}) =>
  Layer.succeed(AggregateRepository, {
    load: <State, Event>(_streamId: string, initialState: State, _evolve: (state: State, event: Event) => State) =>
      opts.loadError
        ? Effect.fail(opts.loadError)
        : Effect.succeed({ state: initialState, version: opts.loadVersion ?? 1 }),
    save: (_streamId, _events, _expectedVersion) =>
      Effect.succeed(opts.saveResult ?? { newVersion: 2 }),
  })

describe('executeCreate', () => {
  it('decide でイベントを生成し、AggregateRepository.save で保存して 201 を返す', async (): Promise<void> => {
    const layer = makeRepoMock({ saveResult: { newVersion: 1 } })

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

  it('decide が失敗したらエラーが伝播する', async (): Promise<void> => {
    const layer = makeRepoMock()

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
  it('正常に更新して結果を返す', async (): Promise<void> => {
    const layer = makeRepoMock({
      loadVersion: 3,
      saveResult: { newVersion: 4 },
    })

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

  it('If-Match バージョンが不一致なら PreconditionFailedError', async (): Promise<void> => {
    const layer = makeRepoMock({
      loadVersion: 5,
    })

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
    if (Exit.isFailure(exit)) {
      const error = exit.cause._tag === 'Fail' ? exit.cause.error : undefined
      expect(error).toBeInstanceOf(PreconditionFailedError)
    }
  })
})

describe('executeUpsert', () => {
  it('未作成集約は version=0 から保存できる', async (): Promise<void> => {
    const layer = makeRepoMock({
      loadError: new AggregateNotFoundError({ streamId: 'Inv-1' }),
      saveResult: { newVersion: 1 },
    })

    const result = await Effect.runPromise(
      executeUpsert({
        streamId: 'Inv-1',
        ifMatchVersion: 0,
        decide: () => Effect.succeed([{ _tag: 'StockReceived' as const }]),
        command: {},
        initialState: { qty: 0 },
        evolve: (s, _e) => s,
      }).pipe(Effect.provide(layer)),
    )

    expect(result.status).toBe(201)
    expect(result.version).toBe(1)
  })

  it('version 不一致なら PreconditionFailedError', async (): Promise<void> => {
    const layer = makeRepoMock({ loadVersion: 2 })

    const exit = await Effect.runPromiseExit(
      executeUpsert({
        streamId: 'Inv-1',
        ifMatchVersion: 0,
        decide: () => Effect.succeed([{ _tag: 'StockReceived' as const }]),
        command: {},
        initialState: { qty: 0 },
        evolve: (s, _e) => s,
      }).pipe(Effect.provide(layer)),
    )

    expect(exit._tag).toBe('Failure')
    if (Exit.isFailure(exit)) {
      const error = exit.cause._tag === 'Fail' ? exit.cause.error : undefined
      expect(error).toBeInstanceOf(PreconditionFailedError)
    }
  })
})

describe('loadOrInit', () => {
  it('集約が存在すれば load した状態を返す', async (): Promise<void> => {
    const layer = makeRepoMock({ loadVersion: 2 })

    const result = await Effect.runPromise(
      loadOrInit('Inv-1', { qty: 0 }, (s, _e) => s).pipe(Effect.provide(layer)),
    )

    expect(result.state).toEqual({ qty: 0 })
    expect(result.version).toBe(2)
  })

  it('集約が存在しなければ初期状態 + version 0 を返す', async (): Promise<void> => {
    const layer = makeRepoMock({
      loadError: new AggregateNotFoundError({ streamId: 'Inv-1' }),
    })

    const result = await Effect.runPromise(
      loadOrInit('Inv-1', { qty: 0 }, (s, _e) => s).pipe(Effect.provide(layer)),
    )

    expect(result.state).toEqual({ qty: 0 })
    expect(result.version).toBe(0)
  })
})
