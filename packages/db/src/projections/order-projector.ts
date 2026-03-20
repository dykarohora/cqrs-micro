import { Effect } from 'effect'
import { SqlClient } from '@effect/sql'
import type { DomainEvent } from '@cqrs-micro/core'
import type { Projector } from './projector.js'
import { parseOrderId } from './stream-id.js'

export const orderProjector: Projector = {
  eventTypes: ['OrderCreated', 'OrderLineAdded', 'OrderConfirmed', 'OrderShipped', 'OrderCancelled'],

  apply: (event: DomainEvent<unknown>) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient
      const p = event.payload as Record<string, unknown>

      switch (event.eventType) {
        case 'OrderCreated':
          yield* sql`
            INSERT INTO read_model.orders (id, order_number, customer_id, status, version, created_at, updated_at)
            VALUES (${p.orderId as string}, ${p.orderNumber as string}, ${p.customerId as string}, 'Draft', 1, NOW(), NOW())
          `
          break

        case 'OrderLineAdded': {
          const orderId = parseOrderId(event.streamId)
          const lineTotal = (p.quantity as number) * (p.unitPrice as number)
          yield* sql`
            INSERT INTO read_model.order_lines (id, order_id, product_id, product_name, quantity, unit_price, line_total)
            VALUES (${p.lineId as string}, ${orderId}, ${p.productId as string}, ${p.productName as string}, ${p.quantity as number}, ${p.unitPrice as number}, ${lineTotal})
          `
          yield* sql`
            UPDATE read_model.orders SET updated_at = NOW(), version = version + 1 WHERE id = ${orderId}
          `
          break
        }

        case 'OrderConfirmed': {
          const orderId = parseOrderId(event.streamId)
          yield* sql`
            UPDATE read_model.orders SET status = 'Confirmed', confirmed_at = ${p.confirmedAt as string}, updated_at = NOW(), version = version + 1
            WHERE id = ${orderId}
          `
          break
        }

        case 'OrderShipped': {
          const orderId = parseOrderId(event.streamId)
          yield* sql`
            UPDATE read_model.orders SET status = 'Shipped', shipped_at = ${p.shippedAt as string}, tracking_number = ${p.trackingNumber as string}, updated_at = NOW(), version = version + 1
            WHERE id = ${orderId}
          `
          break
        }

        case 'OrderCancelled': {
          const orderId = parseOrderId(event.streamId)
          yield* sql`
            UPDATE read_model.orders SET status = 'Cancelled', cancelled_at = ${p.cancelledAt as string}, cancellation_reason = ${p.reason as string}, updated_at = NOW(), version = version + 1
            WHERE id = ${orderId}
          `
          break
        }
      }
    }),
}
