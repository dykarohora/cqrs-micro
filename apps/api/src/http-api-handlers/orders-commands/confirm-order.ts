import { CqrsApi } from '@cqrs-micro/contracts'
import { forOrder, Order, OrderCommands } from '@cqrs-micro/core'
import { HttpApiBuilder } from '@effect/platform'
import { Effect } from 'effect'
import { executeUpdate } from '../../command-handler.js'
import { handleError } from '../../http/error-handler.js'
import { requireIfMatchHeader } from '../../http/version.js'
import { commandResultResponse } from '../common.js'

export const confirmOrderHandler = HttpApiBuilder.handler(
  CqrsApi,
  'ordersCommands',
  'confirmOrder',
  ({ path, headers }: any) : any =>
    Effect.gen(function* () : any {
      const ifMatchVersion = yield* requireIfMatchHeader(headers['if-match'])
      const streamId = forOrder(path.id)
      const command = new OrderCommands.Confirm({})
      const result = yield* executeUpdate({
        streamId,
        ifMatchVersion,
        command,
        initialState: Order.initialState,
        evolve: Order.evolve,
        decide: Order.decide,
      })
      return commandResultResponse(result)
    }).pipe(Effect.catchAll(handleError)),
)
