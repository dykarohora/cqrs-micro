import type { DomainEvent } from '@cqrs-micro/core'
import { generateId } from '@cqrs-micro/core'
import { SqlClient } from '@effect/sql'
import { Effect } from 'effect'
import type { Projector } from './projector.js'
import { parseInvoiceId } from './stream-id.js'

export const invoiceProjector: Projector = {
  eventTypes: ['InvoiceIssued', 'InvoicePaid', 'InvoiceVoided'],

  apply: (event: DomainEvent<unknown>) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient
      const p = event.payload as Record<string, unknown>

      switch (event.eventType) {
        case 'InvoiceIssued': {
          yield* sql`
            INSERT INTO read_model.invoices (id, order_id, invoice_number, status, total_amount, currency, due_date, version, created_at, updated_at)
            VALUES (${p.invoiceId as string}, ${p.orderId as string}, ${p.invoiceNumber as string}, 'Issued', ${p.totalAmount as number}, ${p.currency as string}, ${p.dueDate as string}, 1, NOW(), NOW())
          `
          const lines = p.lines as { description: string; quantity: number; unitPrice: number }[]
          for (const line of lines) {
            const lineId = yield* generateId
            const lineTotal = line.quantity * line.unitPrice
            yield* sql`
              INSERT INTO read_model.invoice_lines (id, invoice_id, description, quantity, unit_price, line_total)
              VALUES (${lineId}, ${p.invoiceId as string}, ${line.description}, ${line.quantity}, ${line.unitPrice}, ${lineTotal})
            `
          }
          break
        }

        case 'InvoicePaid': {
          const invoiceId = parseInvoiceId(event.streamId)
          yield* sql`
            UPDATE read_model.invoices SET status = 'Paid', paid_at = ${p.paidAt as string}, updated_at = NOW(), version = version + 1
            WHERE id = ${invoiceId}
          `
          break
        }

        case 'InvoiceVoided': {
          const invoiceId = parseInvoiceId(event.streamId)
          yield* sql`
            UPDATE read_model.invoices SET status = 'Voided', voided_at = ${p.voidedAt as string}, void_reason = ${p.reason as string}, updated_at = NOW(), version = version + 1
            WHERE id = ${invoiceId}
          `
          break
        }
      }
    }),
}
