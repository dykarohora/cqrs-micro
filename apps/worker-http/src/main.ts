import { Config, Effect, Layer } from 'effect'
import { createServer } from 'node:http'
import * as HttpRouter from '@effect/platform/HttpRouter'
import * as HttpServer from '@effect/platform/HttpServer'
import * as HttpServerRequest from '@effect/platform/HttpServerRequest'
import * as HttpServerResponse from '@effect/platform/HttpServerResponse'
import * as HttpMiddleware from '@effect/platform/HttpMiddleware'
import * as NodeHttpServer from '@effect/platform-node/NodeHttpServer'
import { PgClientLive, orderProjector, invoiceProjector, inventoryProjector } from '@cqrs-micro/db'
import { createSqlProjectionApplier, handleMessage, type DlqPublisher } from '@cqrs-micro/messaging'
import { decodePushEnvelope, InvalidPushEnvelopeError } from './push-envelope.js'

const projectors = [orderProjector, invoiceProjector, inventoryProjector] as const
const applier = createSqlProjectionApplier(projectors)

const dlq: DlqPublisher = {
  publish: (payload) =>
    Effect.logWarning(
      JSON.stringify({
        type: 'dlq',
        ...payload,
      }),
    ),
}

const routes = HttpRouter.empty.pipe(
  HttpRouter.post(
    '/push',
    Effect.gen(function* () {
      const req = yield* HttpServerRequest.HttpServerRequest
      const body = yield* req.json
      const message = yield* decodePushEnvelope(body)

      yield* handleMessage({ applier, dlq, maxAttempts: 10 }, message)

      return yield* HttpServerResponse.json({ ok: true }, { status: 200 })
    }).pipe(
      Effect.catchAll((error) => {
        // Invalid envelope should not trigger endless retries in push mode.
        if (error instanceof InvalidPushEnvelopeError) {
          return HttpServerResponse.json({ ignored: true, reason: error.message }, { status: 200 })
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
  () => createServer(),
  { port: Config.number('PORT').pipe(Config.withDefault(4000)) },
)

const WorkerHttpLayer = routes.pipe(
  HttpServer.serve(HttpMiddleware.logger),
  HttpServer.withLogAddress,
  Layer.provide(ServerLive),
  Layer.provide(PgClientLive),
)

Effect.runFork(Layer.launch(WorkerHttpLayer))
