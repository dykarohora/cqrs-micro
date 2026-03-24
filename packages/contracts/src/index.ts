import { HttpApi, OpenApi } from '@effect/platform'
import { inventoryCommandsGroup, inventoryQueriesGroup } from './inventory.js'
import { invoicesCommandsGroup, invoicesQueriesGroup } from './invoices.js'
import { ordersCommandsGroup, ordersQueriesGroup } from './orders.js'

export const CqrsApi = HttpApi.make('cqrs-micro')
  .annotateContext(
    OpenApi.annotations({
      title: 'CQRS Micro API',
      version: '1.0.0',
      description: 'CQRS microservice API',
    }),
  )
  .add(ordersCommandsGroup)
  .add(ordersQueriesGroup)
  .add(invoicesCommandsGroup)
  .add(invoicesQueriesGroup)
  .add(inventoryCommandsGroup)
  .add(inventoryQueriesGroup)

export * from './common.js'
export * from './inventory.js'
export * from './invoices.js'
export * from './orders.js'
