import type { Effect } from 'effect'

export interface Decider<State, Command, Event, Error = never, Requirements = never> {
  readonly initialState: State
  readonly decide: (command: Command, state: State) => Effect.Effect<readonly Event[], Error, Requirements>
  readonly evolve: (state: State, event: Event) => State
}

export const fold = <State, Event>(
  initialState: State,
  evolve: (state: State, event: Event) => State,
  events: readonly Event[],
): State => events.reduce(evolve, initialState)
