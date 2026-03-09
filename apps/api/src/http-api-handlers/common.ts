import * as Headers from '@effect/platform/Headers'
import * as HttpBody from '@effect/platform/HttpBody'
import * as HttpServerResponse from '@effect/platform/HttpServerResponse'
import { Effect } from 'effect'
import { etagHeader } from '../http/version.js'

export const commandResultResponse = (
  result: { streamId: string; version: number },
): Effect.Effect<HttpServerResponse.HttpServerResponse, HttpBody.HttpBodyError> =>
  HttpServerResponse.json(
    { streamId: result.streamId, version: result.version },
    { status: 201, headers: Headers.fromInput({ etag: etagHeader(result.version) }) },
  )

export const jsonResponse = <T>(
  body: T,
  status = 200,
  headers?: Headers.Input,
): Effect.Effect<HttpServerResponse.HttpServerResponse, HttpBody.HttpBodyError> =>
  HttpServerResponse.json(
    body,
    headers ? { status, headers } : { status },
  )
