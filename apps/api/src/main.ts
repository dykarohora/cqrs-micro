import { createServer } from 'node:http'
import { AggregateRepositoryLive, PgClientLive, PgEventStoreLive } from '@cqrs-micro/command-model'
import { HttpApiBuilder, HttpApiSwagger } from '@effect/platform'
import * as HttpMiddleware from '@effect/platform/HttpMiddleware'
import * as HttpServer from '@effect/platform/HttpServer'
import { NodeRuntime } from '@effect/platform-node'
import * as NodeHttpServer from '@effect/platform-node/NodeHttpServer'
import { Config, Layer } from 'effect'
import { CqrsApiLive } from './http-api.js'

const ServerLive = NodeHttpServer.layerConfig(() => createServer(), {
  port: Config.number('PORT').pipe(Config.withDefault(3000)),
})

const DbLive = AggregateRepositoryLive.pipe(Layer.provideMerge(PgEventStoreLive), Layer.provideMerge(PgClientLive))

const ServerLayer = HttpApiBuilder.serve(HttpMiddleware.logger).pipe(
  Layer.provide(HttpApiSwagger.layer({ path: '/docs' })),
  Layer.provide(CqrsApiLive),
  HttpServer.withLogAddress,
  Layer.provide(ServerLive),
  Layer.provide(DbLive),
)

NodeRuntime.runMain(Layer.launch(ServerLayer))
