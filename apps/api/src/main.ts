import { Config, Layer } from 'effect'
import { createServer } from 'node:http'
import * as HttpRouter from '@effect/platform/HttpRouter'
import * as HttpServer from '@effect/platform/HttpServer'
import * as HttpMiddleware from '@effect/platform/HttpMiddleware'
import * as NodeHttpServer from '@effect/platform-node/NodeHttpServer'
import { NodeRuntime } from '@effect/platform-node'
import { PgClientLive, PgEventStoreLive, PgAggregateRepositoryLive } from '@cqrs-micro/db'
import { orderRoutes } from './routes/order-routes.js'
import { invoiceRoutes } from './routes/invoice-routes.js'
import { inventoryRoutes } from './routes/inventory-routes.js'

const app = HttpRouter.empty.pipe(
  HttpRouter.mount('/api/orders', orderRoutes),
  HttpRouter.mount('/api/invoices', invoiceRoutes),
  HttpRouter.mount('/api/inventory', inventoryRoutes),
)

const ServerLive = NodeHttpServer.layerConfig(
  () => createServer(),
  { port: Config.number('PORT').pipe(Config.withDefault(3000)) },
)

const DbLive = PgAggregateRepositoryLive.pipe(
  Layer.provideMerge(PgEventStoreLive),
  Layer.provideMerge(PgClientLive),
)

const ServerLayer = app.pipe(
  HttpServer.serve(HttpMiddleware.logger),
  HttpServer.withLogAddress,
  Layer.provide(ServerLive),
  Layer.provide(DbLive),
)

NodeRuntime.runMain(Layer.launch(ServerLayer))
