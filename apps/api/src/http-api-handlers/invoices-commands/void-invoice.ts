import { CqrsApi } from '@cqrs-micro/contracts'
import { forInvoice, Invoice, InvoiceCommands } from '@cqrs-micro/core'
import { HttpApiBuilder } from '@effect/platform'
import { Effect } from 'effect'
import { executeUpdate } from '../../command-handler.js'
import { handleError } from '../../http/error-handler.js'
import { requireIfMatchHeader } from '../../http/version.js'
import { commandResultResponse } from '../common.js'

export const voidInvoiceHandler = HttpApiBuilder.handler(
  CqrsApi,
  'invoicesCommands',
  'voidInvoice',
  ({ payload, path, headers }: any) : any =>
    Effect.gen(function* () : any {
      const ifMatchVersion = yield* requireIfMatchHeader(headers['if-match'])
      const streamId = forInvoice(path.id)
      const command = new InvoiceCommands.Void({ reason: payload.reason })
      const result = yield* executeUpdate({
        streamId,
        ifMatchVersion,
        command,
        initialState: Invoice.initialState,
        evolve: Invoice.evolve,
        decide: Invoice.decide,
      })
      return commandResultResponse(result)
    }).pipe(Effect.catchAll(handleError)),
)
