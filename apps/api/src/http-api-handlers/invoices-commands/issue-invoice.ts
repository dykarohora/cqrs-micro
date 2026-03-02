import { CqrsApi } from '@cqrs-micro/contracts'
import { forInvoice, generateId, Invoice, InvoiceCommands } from '@cqrs-micro/core'
import { HttpApiBuilder } from '@effect/platform'
import { Effect } from 'effect'
import { executeCreate } from '../../command-handler.js'
import { handleError } from '../../http/error-handler.js'
import { commandResultResponse } from '../common.js'

export const issueInvoiceHandler = HttpApiBuilder.handler(
  CqrsApi,
  'invoicesCommands',
  'issueInvoice',
  ({ payload }: any) : any =>
    Effect.gen(function* () : any {
      const invoiceId = yield* generateId
      const streamId = forInvoice(invoiceId)
      const command = new InvoiceCommands.Issue({
        invoiceId,
        orderId: payload.orderId,
        invoiceNumber: payload.invoiceNumber,
        lines: payload.lines,
        currency: payload.currency,
        dueDate: payload.dueDate,
      })
      const result = yield* executeCreate({
        streamId,
        command,
        initialState: Invoice.initialState,
        decide: Invoice.decide,
      })
      return commandResultResponse(result)
    }).pipe(Effect.catchAll(handleError)),
)
