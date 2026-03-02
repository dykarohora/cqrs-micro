import { Effect, Option } from 'effect'
import * as HttpServerRequest from '@effect/platform/HttpServerRequest'
import * as HttpServerResponse from '@effect/platform/HttpServerResponse'
import * as Headers from '@effect/platform/Headers'
import { etagHeader, requireIfMatchHeader } from './version.js'

export const requireIfMatch = (req: HttpServerRequest.HttpServerRequest): Effect.Effect<number, unknown> => {
  const header = Option.getOrUndefined(Headers.get(req.headers, 'if-match'))
  return requireIfMatchHeader(header)
}

export const commandResult = (
  result: { streamId: string; version: number },
): Effect.Effect<HttpServerResponse.HttpServerResponse, unknown> =>
  HttpServerResponse.json(
    { streamId: result.streamId, version: result.version },
    { status: 201, headers: Headers.fromInput({ etag: etagHeader(result.version) }) },
  )
