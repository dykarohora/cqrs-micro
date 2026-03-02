import { CqrsApi } from '@cqrs-micro/contracts'
import { HttpApiBuilder } from '@effect/platform'
import { addOrderLineHandler } from './orders-commands/add-order-line.js'
import { cancelOrderHandler } from './orders-commands/cancel-order.js'
import { confirmOrderHandler } from './orders-commands/confirm-order.js'
import { createOrderHandler } from './orders-commands/create-order.js'
import { shipOrderHandler } from './orders-commands/ship-order.js'
import { getOrderHandler } from './orders-queries/get-order.js'
import { listOrdersHandler } from './orders-queries/list-orders.js'

export const ordersCommandsGroupLive = HttpApiBuilder.group(CqrsApi, 'ordersCommands', (handlers: any) : any =>
  handlers
    .handle('createOrder', createOrderHandler)
    .handle('addOrderLine', addOrderLineHandler)
    .handle('confirmOrder', confirmOrderHandler)
    .handle('shipOrder', shipOrderHandler)
    .handle('cancelOrder', cancelOrderHandler),
)

export const ordersQueriesGroupLive = HttpApiBuilder.group(CqrsApi, 'ordersQueries', (handlers: any) : any =>
  handlers
    .handle('getOrder', getOrderHandler)
    .handle('listOrders', listOrdersHandler),
)
