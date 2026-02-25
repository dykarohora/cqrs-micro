import type { Effect } from 'effect'

/** 集約の振る舞いを表す汎用 Decider インターフェース。 */
export interface Decider<State, Command, Event, Error = never, Requirements = never> {
  readonly initialState: State
  readonly decide: (command: Command, state: State) => Effect.Effect<readonly Event[], Error, Requirements>
  readonly evolve: (state: State, event: Event) => State
}

/** 初期状態にイベント列を順次適用して最新状態を得る。 */
export const fold = <State, Event>(
  initialState: State,
  evolve: (state: State, event: Event) => State,
  events: readonly Event[],
): State => events.reduce(evolve, initialState)
