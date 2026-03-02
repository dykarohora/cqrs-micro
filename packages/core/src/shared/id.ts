import { Effect } from 'effect'
import { uuidv7 } from 'uuidv7'

/** 時系列ソート可能な UUIDv7 を生成する。 */
export const generateId: Effect.Effect<string> = Effect.sync(() : any => uuidv7())
