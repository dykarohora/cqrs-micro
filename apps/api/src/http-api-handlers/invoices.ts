import { CqrsApi } from '@cqrs-micro/contracts'
import { HttpApiBuilder } from '@effect/platform'
import { issueInvoiceHandler } from './invoices-commands/issue-invoice.js'
import { payInvoiceHandler } from './invoices-commands/pay-invoice.js'
import { voidInvoiceHandler } from './invoices-commands/void-invoice.js'
import { getInvoiceHandler } from './invoices-queries/get-invoice.js'
import { listInvoicesHandler } from './invoices-queries/list-invoices.js'

export const invoicesCommandsGroupLive = HttpApiBuilder.group(CqrsApi, 'invoicesCommands', (handlers: any) : any =>
  handlers
    .handle('issueInvoice', issueInvoiceHandler)
    .handle('payInvoice', payInvoiceHandler)
    .handle('voidInvoice', voidInvoiceHandler),
)

export const invoicesQueriesGroupLive = HttpApiBuilder.group(CqrsApi, 'invoicesQueries', (handlers: any) : any =>
  handlers
    .handle('getInvoice', getInvoiceHandler)
    .handle('listInvoices', listInvoicesHandler),
)
