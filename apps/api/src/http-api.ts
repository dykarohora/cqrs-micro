import { CqrsApi } from '@cqrs-micro/contracts'
import { type HttpApi, HttpApiBuilder } from '@effect/platform'
import { Layer } from 'effect'
import { inventoryCommandsGroupLive, inventoryQueriesGroupLive } from './http-api-handlers/inventory.js'
import { invoicesCommandsGroupLive, invoicesQueriesGroupLive } from './http-api-handlers/invoices.js'
import { ordersCommandsGroupLive, ordersQueriesGroupLive } from './http-api-handlers/orders.js'

export { CqrsApi }

export const CqrsApiLive = HttpApiBuilder.api(CqrsApi).pipe(
  Layer.provide(ordersCommandsGroupLive),
  Layer.provide(ordersQueriesGroupLive),
  Layer.provide(invoicesCommandsGroupLive),
  Layer.provide(invoicesQueriesGroupLive),
  Layer.provide(inventoryCommandsGroupLive),
  Layer.provide(inventoryQueriesGroupLive),
) as Layer.Layer<HttpApi.Api, never, never>
