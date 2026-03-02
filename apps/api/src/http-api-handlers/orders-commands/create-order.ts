import { CqrsApi } from '@cqrs-micro/contracts'
import { forOrder, Order, OrderCommands, generateId } from '@cqrs-micro/core'
import { HttpApiBuilder } from '@effect/platform'
import { Effect } from 'effect'
import { executeCreate } from '../../command-handler.js'
import { handleError } from '../../http/error-handler.js'
import { commandResultResponse } from '../common.js'

export const createOrderHandler = HttpApiBuilder.handler(
  CqrsApi,
  'ordersCommands',
  'createOrder',
  ({ payload }: any) : any =>
    Effect.gen(function* () : any {
      const orderId = yield* generateId
      const streamId = forOrder(orderId)
      const command = new OrderCommands.CreateOrder({
        orderId,
        customerId: payload.customerId,
        orderNumber: payload.orderNumber,
      })
      const result = yield* executeCreate({
        streamId,
        command,
        initialState: Order.initialState,
        decide: Order.decide,
      })
      return commandResultResponse(result)
    }).pipe(Effect.catchAll(handleError)),
)
