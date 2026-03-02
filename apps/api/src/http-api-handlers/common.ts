import * as Headers from '@effect/platform/Headers'
import * as HttpServerResponse from '@effect/platform/HttpServerResponse'
import { etagHeader } from '../http/version.js'

export const commandResultResponse = (
  result: { streamId: string; version: number },
): HttpServerResponse.HttpServerResponse =>
  HttpServerResponse.unsafeJson(
    { streamId: result.streamId, version: result.version },
    { status: 201, headers: Headers.fromInput({ etag: etagHeader(result.version) }) },
  )

export const jsonResponse = (
  body: unknown,
  status = 200,
  headers?: Headers.Input,
): HttpServerResponse.HttpServerResponse => HttpServerResponse.unsafeJson(
  body,
  headers ? { status, headers } : { status },
)
