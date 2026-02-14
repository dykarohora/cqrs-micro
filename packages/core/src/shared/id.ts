import { Effect } from 'effect'
import { uuidv7 } from 'uuidv7'

export const generateId: Effect.Effect<string> = Effect.sync(() => uuidv7())
