import { HttpApi, HttpApiBuilder } from '@effect/platform'
import { CqrsApi } from '@cqrs-micro/contracts'
import { Layer } from 'effect'
import { inventoryGroupLive } from './http-api-handlers/inventory.js'
import { invoicesGroupLive } from './http-api-handlers/invoices.js'
import { ordersGroupLive } from './http-api-handlers/orders.js'

export { CqrsApi }

export const CqrsApiLive = HttpApiBuilder.api(CqrsApi).pipe(
  Layer.provide(ordersGroupLive),
  Layer.provide(invoicesGroupLive),
  Layer.provide(inventoryGroupLive),
) as Layer.Layer<HttpApi.Api, never, never>
