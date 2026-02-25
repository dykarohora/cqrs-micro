import * as Headers from '@effect/platform/Headers'
import * as HttpServerRequest from '@effect/platform/HttpServerRequest'
import * as HttpServerResponse from '@effect/platform/HttpServerResponse'
import { Effect, Schema } from 'effect'
import { etagHeader } from '../http/version.js'

export const decodeJsonBody = <A, I, R>(
  request: HttpServerRequest.HttpServerRequest,
  schema: Schema.Schema<A, I, R>,
) => Effect.flatMap(request.json, Schema.decodeUnknown(schema))

export const commandResultResponse = (result: { streamId: string; version: number }) =>
  HttpServerResponse.unsafeJson(
    { streamId: result.streamId, version: result.version },
    { status: 201, headers: Headers.fromInput({ etag: etagHeader(result.version) }) },
  )

export const jsonResponse = (
  body: unknown,
  status = 200,
  headers?: Headers.Input,
) => HttpServerResponse.unsafeJson(
  body,
  headers ? { status, headers } : { status },
)
