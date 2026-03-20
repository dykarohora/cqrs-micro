import { Effect } from 'effect'
import { SqlClient } from '@effect/sql'
import type { DomainEvent } from '@cqrs-micro/core'
import { generateId } from '@cqrs-micro/core'
import type { Projector } from './projector.js'
import { parseInventoryParts } from './stream-id.js'

export const inventoryProjector: Projector = {
  eventTypes: ['StockReceived', 'StockReserved', 'StockReleased', 'StockShipped'],

  apply: (event: DomainEvent<unknown>) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient
      const p = event.payload as Record<string, unknown>

      switch (event.eventType) {
        case 'StockReceived': {
          const warehouseId = p.warehouseId as string
          const productId = p.productId as string
          const quantity = p.quantity as number

          yield* sql`
            INSERT INTO read_model.inventory_items (id, warehouse_id, product_id, quantity_on_hand, quantity_reserved, version, updated_at)
            VALUES (${`${warehouseId}-${productId}`}, ${warehouseId}, ${productId}, ${quantity}, 0, 1, NOW())
            ON CONFLICT (warehouse_id, product_id)
            DO UPDATE SET quantity_on_hand = read_model.inventory_items.quantity_on_hand + ${quantity}, version = read_model.inventory_items.version + 1, updated_at = NOW()
          `

          const ledgerId = yield* generateId
          yield* sql`
            INSERT INTO read_model.inventory_ledger (id, warehouse_id, product_id, event_type, quantity, reference, occurred_at)
            VALUES (${ledgerId}, ${warehouseId}, ${productId}, 'StockReceived', ${quantity}, ${p.reference as string}, ${event.occurredAt.toISOString()})
          `
          break
        }

        case 'StockReserved': {
          const { warehouseId, productId } = parseInventoryParts(event.streamId)
          const quantity = p.quantity as number

          yield* sql`
            UPDATE read_model.inventory_items SET quantity_reserved = quantity_reserved + ${quantity}, version = version + 1, updated_at = NOW()
            WHERE warehouse_id = ${warehouseId} AND product_id = ${productId}
          `

          const ledgerId = yield* generateId
          yield* sql`
            INSERT INTO read_model.inventory_ledger (id, warehouse_id, product_id, event_type, quantity, reference, occurred_at)
            VALUES (${ledgerId}, ${warehouseId}, ${productId}, 'StockReserved', ${quantity}, ${p.orderId as string}, ${event.occurredAt.toISOString()})
          `
          break
        }

        case 'StockReleased': {
          const { warehouseId, productId } = parseInventoryParts(event.streamId)
          const quantity = p.quantity as number

          yield* sql`
            UPDATE read_model.inventory_items SET quantity_reserved = quantity_reserved - ${quantity}, version = version + 1, updated_at = NOW()
            WHERE warehouse_id = ${warehouseId} AND product_id = ${productId}
          `

          const ledgerId = yield* generateId
          yield* sql`
            INSERT INTO read_model.inventory_ledger (id, warehouse_id, product_id, event_type, quantity, reference, occurred_at)
            VALUES (${ledgerId}, ${warehouseId}, ${productId}, 'StockReleased', ${quantity}, ${p.orderId as string}, ${event.occurredAt.toISOString()})
          `
          break
        }

        case 'StockShipped': {
          const { warehouseId, productId } = parseInventoryParts(event.streamId)
          const quantity = p.quantity as number

          yield* sql`
            UPDATE read_model.inventory_items SET
              quantity_on_hand = quantity_on_hand - ${quantity},
              quantity_reserved = quantity_reserved - ${quantity},
              version = version + 1, updated_at = NOW()
            WHERE warehouse_id = ${warehouseId} AND product_id = ${productId}
          `

          const ledgerId = yield* generateId
          yield* sql`
            INSERT INTO read_model.inventory_ledger (id, warehouse_id, product_id, event_type, quantity, reference, occurred_at)
            VALUES (${ledgerId}, ${warehouseId}, ${productId}, 'StockShipped', ${quantity}, ${p.orderId as string}, ${event.occurredAt.toISOString()})
          `
          break
        }
      }
    }),
}
