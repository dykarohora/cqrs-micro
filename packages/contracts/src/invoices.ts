import { HttpApiEndpoint, HttpApiGroup } from '@effect/platform'
import { InvoiceEvents } from '@cqrs-micro/core'
import { Schema } from 'effect'
import { CommandResult, IfMatchRequired, idParam } from './common.js'

export const InvoiceListParams = Schema.Struct({
  status: Schema.optional(Schema.String),
  limit: Schema.optional(Schema.NumberFromString),
  offset: Schema.optional(Schema.NumberFromString),
})

export const IssueInvoiceBody = Schema.Struct({
  orderId: Schema.String,
  invoiceNumber: Schema.String,
  lines: Schema.NonEmptyArray(InvoiceEvents.InvoiceLineSchema),
  currency: Schema.String,
  dueDate: Schema.String,
})

export const PayInvoiceBody = Schema.Struct({
  amount: Schema.Number.pipe(Schema.greaterThan(0)),
})

export const VoidInvoiceBody = Schema.Struct({
  reason: Schema.String,
})

export const invoicesCommandsGroup = HttpApiGroup.make('invoicesCommands')
  .add(
    HttpApiEndpoint.post('issueInvoice', '/')
      .setPayload(IssueInvoiceBody)
      .addSuccess(CommandResult),
  )
  .add(
    HttpApiEndpoint.post('payInvoice')`/${idParam}/pay`
      .setHeaders(IfMatchRequired)
      .setPayload(PayInvoiceBody)
      .addSuccess(CommandResult),
  )
  .add(
    HttpApiEndpoint.post('voidInvoice')`/${idParam}/void`
      .setHeaders(IfMatchRequired)
      .setPayload(VoidInvoiceBody)
      .addSuccess(CommandResult),
  )
  .prefix('/api/invoices')

export const invoicesQueriesGroup = HttpApiGroup.make('invoicesQueries')
  .add(
    HttpApiEndpoint.get('getInvoice')`/${idParam}`
      .addSuccess(Schema.Unknown),
  )
  .add(
    HttpApiEndpoint.get('listInvoices', '/')
      .setUrlParams(InvoiceListParams)
      .addSuccess(Schema.Unknown),
  )
  .prefix('/api/invoices')
