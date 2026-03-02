import { Effect } from 'effect'
import { wrapEvents, unwrapEnvelopeEvolve } from '@cqrs-micro/core'
import { AggregateRepository } from '@cqrs-micro/db'
import { PreconditionFailedError } from './http/version.js'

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

export const executeCreate = <Command, State, Event, E>(
  opts: CreateOptions<Command, State, Event, E>,
): Effect.Effect<{ readonly status: 201; readonly streamId: string; readonly version: number }, unknown, AggregateRepository> =>
  Effect.gen(function* () : any {
    const repo = yield* AggregateRepository
    const events = yield* opts.decide(opts.command, opts.initialState)
    const wrapped = yield* wrapEvents(opts.streamId, events)
    const { newVersion } = yield* repo.save(opts.streamId, wrapped, 0)
    return { status: 201 as const, streamId: opts.streamId, version: newVersion }
  })

export const executeUpdate = <Command, State, Event, E>(
  opts: UpdateOptions<Command, State, Event, E>,
): Effect.Effect<{ readonly status: 201; readonly streamId: string; readonly version: number }, unknown, AggregateRepository> =>
  Effect.gen(function* () : any {
    const repo = yield* AggregateRepository
    const { state, version } = yield* repo.load(
      opts.streamId,
      opts.initialState,
      unwrapEnvelopeEvolve(opts.evolve),
    )
    if (version !== opts.ifMatchVersion) {
      return yield* Effect.fail(new PreconditionFailedError({ expected: opts.ifMatchVersion, actual: version }))
    }
    const events = yield* opts.decide(opts.command, state as State)
    const wrapped = yield* wrapEvents(opts.streamId, events)
    const { newVersion } = yield* repo.save(opts.streamId, wrapped, version)
    return { status: 201 as const, streamId: opts.streamId, version: newVersion }
  })

export const loadOrInit = <State, Event>(
  streamId: string,
  initialState: State,
  evolve: (state: State, event: Event) => State,
): Effect.Effect<{ readonly state: State; readonly version: number }, unknown, AggregateRepository> =>
  Effect.gen(function* () : any {
    const repo = yield* AggregateRepository
    return yield* repo.load(streamId, initialState, unwrapEnvelopeEvolve(evolve)).pipe(
      Effect.catchTag('AggregateNotFoundError', () : any =>
        Effect.succeed({ state: initialState, version: 0 }),
      ),
    )
  })
