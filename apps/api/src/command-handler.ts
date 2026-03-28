import { AggregateRepository, type EventStoreError } from '@cqrs-micro/command-model'
import { unwrapEnvelopeEvolve, wrapEvents } from '@cqrs-micro/core'
import { Data, Duration, Effect } from 'effect'

const COMMAND_TIMEOUT = Duration.seconds(10)

export class CommandTimeoutError extends Data.TaggedError('CommandTimeoutError') {}

interface CreateOptions<Command, State, Event, E> {
  readonly streamId: string
  readonly command: Command
  readonly initialState: State
  readonly decide: (command: Command, state: State) => Effect.Effect<readonly (Event & { readonly _tag: string })[], E>
}

interface UpdateOptions<Command, State, Event, E> {
  readonly streamId: string
  readonly ifMatchVersion: number
  readonly command: Command
  readonly initialState: State
  readonly evolve: (state: State, event: Event) => State
  readonly decide: (command: Command, state: State) => Effect.Effect<readonly (Event & { readonly _tag: string })[], E>
}

interface UpsertOptions<Command, State, Event, E> {
  readonly streamId: string
  readonly ifMatchVersion: number
  readonly command: Command
  readonly initialState: State
  readonly evolve: (state: State, event: Event) => State
  readonly decide: (command: Command, state: State) => Effect.Effect<readonly (Event & { readonly _tag: string })[], E>
}

export class PreconditionFailedError extends Data.TaggedError('PreconditionFailedError')<{
  readonly expected: number
  readonly actual: number
}> {}

export const ensureExpectedVersion = (
  expectedVersion: number,
  actualVersion: number,
): Effect.Effect<void, PreconditionFailedError> =>
  expectedVersion === actualVersion
    ? Effect.void
    : Effect.fail(new PreconditionFailedError({ expected: expectedVersion, actual: actualVersion }))

/**
 * 新規集約に対してコマンドを評価し、生成イベントを永続化して作成結果を返す。
 */
export const executeCreate = <Command, State, Event, E>(opts: CreateOptions<Command, State, Event, E>) =>
  Effect.gen(function* () {
    const repo = yield* AggregateRepository
    const events = yield* opts.decide(opts.command, opts.initialState)
    const wrapped = yield* wrapEvents(opts.streamId, events)
    const { newVersion } = yield* repo.save(opts.streamId, wrapped, 0)
    return { status: 201 as const, streamId: opts.streamId, version: newVersion }
  }).pipe(Effect.timeoutFail({ duration: COMMAND_TIMEOUT, onTimeout: () => new CommandTimeoutError() }))

/**
 * 既存集約をロードし、If-Match 相当のバージョン検証後に更新イベントを永続化する。
 */
export const executeUpdate = <Command, State, Event, E>(opts: UpdateOptions<Command, State, Event, E>) =>
  Effect.gen(function* () {
    const repo = yield* AggregateRepository
    const { state, version } = yield* repo.load(opts.streamId, opts.initialState, unwrapEnvelopeEvolve(opts.evolve))
    yield* ensureExpectedVersion(opts.ifMatchVersion, version)
    const events = yield* opts.decide(opts.command, state as State)
    const wrapped = yield* wrapEvents(opts.streamId, events)
    const { newVersion } = yield* repo.save(opts.streamId, wrapped, version)
    return { status: 201 as const, streamId: opts.streamId, version: newVersion }
  }).pipe(Effect.timeoutFail({ duration: COMMAND_TIMEOUT, onTimeout: () => new CommandTimeoutError() }))

/**
 * 集約が未作成なら初期状態から、既存なら現在状態からコマンドを評価してイベントを永続化する。
 */
export const executeUpsert = <Command, State, Event, E>(opts: UpsertOptions<Command, State, Event, E>) =>
  Effect.gen(function* () {
    const repo = yield* AggregateRepository
    const { state, version } = yield* loadOrInit(opts.streamId, opts.initialState, opts.evolve)
    yield* ensureExpectedVersion(opts.ifMatchVersion, version)
    const events = yield* opts.decide(opts.command, state)
    const wrapped = yield* wrapEvents(opts.streamId, events)
    const { newVersion } = yield* repo.save(opts.streamId, wrapped, version)
    return { status: 201 as const, streamId: opts.streamId, version: newVersion }
  }).pipe(Effect.timeoutFail({ duration: COMMAND_TIMEOUT, onTimeout: () => new CommandTimeoutError() }))

/**
 * 集約をロードし、未作成なら初期状態と version=0 を返す。
 */
export const loadOrInit = <State, Event>(
  streamId: string,
  initialState: State,
  evolve: (state: State, event: Event) => State,
): Effect.Effect<{ readonly state: State; readonly version: number }, EventStoreError, AggregateRepository> =>
  Effect.gen(function* () {
    const repo = yield* AggregateRepository
    return yield* repo
      .load(streamId, initialState, unwrapEnvelopeEvolve(evolve))
      // まだ集約が永続化されていない場合は初期状態として返す
      .pipe(Effect.catchTag('AggregateNotFoundError', () => Effect.succeed({ state: initialState, version: 0 })))
  })
