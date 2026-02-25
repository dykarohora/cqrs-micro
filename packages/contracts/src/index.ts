import { HttpApi, OpenApi } from '@effect/platform'
import { inventoryGroup } from './inventory.js'
import { invoicesGroup } from './invoices.js'
import { ordersGroup } from './orders.js'

export const CqrsApi = HttpApi.make('cqrs-micro').annotateContext(
  OpenApi.annotations({
    title: 'CQRS Micro API',
    version: '1.0.0',
    description: 'CQRS microservice API',
  }),
)
  .add(ordersGroup)
  .add(invoicesGroup)
  .add(inventoryGroup)

export * from './common.js'
export * from './orders.js'
export * from './invoices.js'
export * from './inventory.js'
