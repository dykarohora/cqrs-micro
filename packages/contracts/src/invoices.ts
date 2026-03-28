import { InvoiceEvents } from '@cqrs-micro/core'
import { HttpApiEndpoint, HttpApiGroup } from '@effect/platform'
import { Schema } from 'effect'
import { CommandResult, IfMatchRequired, idParam, NotFoundError } from './common.js'

export const InvoiceLine = Schema.Struct({
  id: Schema.String,
  invoice_id: Schema.String,
  description: Schema.String,
  quantity: Schema.Number,
  unit_price: Schema.Number,
  line_total: Schema.Number,
})

export const InvoiceStatus = Schema.Union(Schema.Literal('Issued'), Schema.Literal('Paid'), Schema.Literal('Voided'))

export const InvoiceSummary = Schema.Struct({
  id: Schema.String,
  order_id: Schema.String,
  invoice_number: Schema.String,
  status: InvoiceStatus,
  total_amount: Schema.Number,
  currency: Schema.String,
  due_date: Schema.String,
  version: Schema.Number,
  created_at: Schema.String,
  updated_at: Schema.String,
  paid_at: Schema.NullOr(Schema.String),
  voided_at: Schema.NullOr(Schema.String),
  void_reason: Schema.NullOr(Schema.String),
})

export const InvoiceDetail = Schema.Struct({
  ...InvoiceSummary.fields,
  lines: Schema.Array(InvoiceLine),
})

export const InvoiceListResponse = Schema.Struct({
  items: Schema.Array(InvoiceSummary),
  total: Schema.Number,
})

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
  .add(HttpApiEndpoint.post('issueInvoice', '/').setPayload(IssueInvoiceBody).addSuccess(CommandResult))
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
    HttpApiEndpoint.get('getInvoice')`/${idParam}`.addSuccess(InvoiceDetail).addError(NotFoundError, { status: 404 }),
  )
  .add(HttpApiEndpoint.get('listInvoices', '/').setUrlParams(InvoiceListParams).addSuccess(InvoiceListResponse))
  .prefix('/api/invoices')
