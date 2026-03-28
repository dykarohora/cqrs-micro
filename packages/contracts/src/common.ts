import { HttpApiSchema } from '@effect/platform'
import { Schema } from 'effect'

export class NotFoundError extends Schema.TaggedError<NotFoundError>()('NotFoundError', {
  message: Schema.optional(Schema.String),
}) {}

export const IfMatchRequired = Schema.Struct({
  'if-match': Schema.String,
})

export const IfMatchOptional = Schema.Struct({
  'if-match': Schema.optional(Schema.String),
})

export const CommandResult = Schema.Struct({
  streamId: Schema.String,
  version: Schema.Number,
})

export const idParam = HttpApiSchema.param('id', Schema.String)
