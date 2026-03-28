import { CqrsApi, LedgerItem } from '@cqrs-micro/contracts'
import { HttpApiBuilder } from '@effect/platform'
import { SqlClient, SqlSchema } from '@effect/sql'
import { Effect, Schema } from 'effect'

export const listInventoryLedgerHandler = HttpApiBuilder.handler(
  CqrsApi,
  'inventoryQueries',
  'listInventoryLedger',
  ({ urlParams }) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient

      const queryLedger = SqlSchema.findAll({
        Request: Schema.Struct({
          warehouseId: Schema.optional(Schema.String),
          productId: Schema.optional(Schema.String),
          limit: Schema.Number,
          offset: Schema.Number,
        }),
        Result: LedgerItem,
        execute: ({ warehouseId, productId, limit, offset }) =>
          warehouseId && productId
            ? sql`
                SELECT * FROM read_model.inventory_ledger
                WHERE warehouse_id = ${warehouseId} AND product_id = ${productId}
                ORDER BY occurred_at DESC LIMIT ${limit} OFFSET ${offset}
              `
            : warehouseId
              ? sql`
                  SELECT * FROM read_model.inventory_ledger
                  WHERE warehouse_id = ${warehouseId}
                  ORDER BY occurred_at DESC LIMIT ${limit} OFFSET ${offset}
                `
              : sql`
                  SELECT * FROM read_model.inventory_ledger
                  ORDER BY occurred_at DESC LIMIT ${limit} OFFSET ${offset}
                `,
      })

      const warehouseId = urlParams.warehouseId
      const productId = urlParams.productId
      const limit = urlParams.limit ?? 20
      const offset = urlParams.offset ?? 0

      const items = yield* queryLedger({ warehouseId, productId, limit, offset })

      const countResult =
        warehouseId && productId
          ? yield* sql<{
              readonly total: number
            }>`SELECT count(*)::int as total FROM read_model.inventory_ledger WHERE warehouse_id = ${warehouseId} AND product_id = ${productId}`
          : warehouseId
            ? yield* sql<{
                readonly total: number
              }>`SELECT count(*)::int as total FROM read_model.inventory_ledger WHERE warehouse_id = ${warehouseId}`
            : yield* sql<{ readonly total: number }>`SELECT count(*)::int as total FROM read_model.inventory_ledger`

      return { items, total: countResult[0]?.total ?? 0 }
    }).pipe(Effect.orDie),
)
