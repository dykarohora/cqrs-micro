import { Config, Effect, Layer } from 'effect'
import { createServer } from 'node:http'
import * as HttpRouter from '@effect/platform/HttpRouter'
import * as HttpServer from '@effect/platform/HttpServer'
import * as HttpServerRequest from '@effect/platform/HttpServerRequest'
import * as HttpServerResponse from '@effect/platform/HttpServerResponse'
import * as HttpMiddleware from '@effect/platform/HttpMiddleware'
import * as NodeHttpServer from '@effect/platform-node/NodeHttpServer'
import { NodeRuntime } from '@effect/platform-node'
import {
  inventoryProjector,
  invoiceProjector,
  orderProjector,
  PgClientLive,
  PgProjectionApplierLive,
  ProjectionApplier,
} from '@cqrs-micro/read-model'
import { decodePushEnvelope } from './push-handler.js'

const projectors = [orderProjector, invoiceProjector, inventoryProjector] as const

const MAX_ATTEMPTS = 10

const toErrorString = (error: unknown): string =>
  error instanceof Error ? `${error.name}: ${error.message}` : String(error)

const hasTag = (error: unknown, tag: string): boolean =>
  typeof error === 'object' && error !== null && '_tag' in error && (error as { _tag: string })._tag === tag

const routes = HttpRouter.empty.pipe(
  HttpRouter.post(
    '/',
    Effect.gen(function* () {
      const req = yield* HttpServerRequest.HttpServerRequest
      const body = yield* req.json
      const message = yield* decodePushEnvelope(body)
      const applier = yield* ProjectionApplier

      return yield* applier.apply(message).pipe(
        Effect.flatMap(() => HttpServerResponse.json({ ok: true }, { status: 200 })),
        Effect.catchAll((error) =>
          message.attempts >= MAX_ATTEMPTS
            ? HttpServerResponse.json({ ok: true }, { status: 200 })
            : HttpServerResponse.json({ error: toErrorString(error) }, { status: 500 }),
        ),
      )
    }).pipe(
      Effect.catchAll((error: unknown) => {
        if (hasTag(error, 'InvalidPushEnvelopeError')) {
          const e = error as { reason: string }
          return HttpServerResponse.json({ ignored: true, reason: e.reason }, { status: 200 })
        }
        return HttpServerResponse.json(
          { error: error instanceof Error ? error.message : String(error) },
          { status: 500 },
        )
      }),
    ),
  ),
)

const ServerLive = NodeHttpServer.layerConfig(
  (): ReturnType<typeof createServer> => createServer(),
  { port: Config.number('PORT').pipe(Config.withDefault(3001)) },
)

const ProjectionApplierLayer = PgProjectionApplierLive([...projectors]).pipe(Layer.provide(PgClientLive))

const ServerLayer = routes.pipe(
  HttpServer.serve(HttpMiddleware.logger),
  HttpServer.withLogAddress,
  Layer.provide(ServerLive),
  Layer.provide(ProjectionApplierLayer),
)

NodeRuntime.runMain(Layer.launch(ServerLayer))
