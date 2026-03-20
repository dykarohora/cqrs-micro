import { CqrsApi } from '@cqrs-micro/contracts'
import { HttpApiBuilder } from '@effect/platform'
import * as SqlClient from '@effect/sql/SqlClient'
import { Effect } from 'effect'
import { handleError } from '../../http/error-handler.js'
import { jsonResponse } from '../common.js'

export const listInventoryLedgerHandler = HttpApiBuilder.handler(
  CqrsApi,
  'inventoryQueries',
  'listInventoryLedger',
  ({ urlParams }) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient
      const warehouseId = urlParams.warehouseId
      const productId = urlParams.productId
      const limit = urlParams.limit ?? 20
      const offset = urlParams.offset ?? 0

      const items =
        warehouseId && productId
          ? yield* sql`
              SELECT * FROM read_model.inventory_ledger
              WHERE warehouse_id = ${warehouseId} AND product_id = ${productId}
              ORDER BY occurred_at DESC LIMIT ${limit} OFFSET ${offset}
            `
          : warehouseId
            ? yield* sql`
                SELECT * FROM read_model.inventory_ledger
                WHERE warehouse_id = ${warehouseId}
                ORDER BY occurred_at DESC LIMIT ${limit} OFFSET ${offset}
              `
            : yield* sql`
                SELECT * FROM read_model.inventory_ledger
                ORDER BY occurred_at DESC LIMIT ${limit} OFFSET ${offset}
              `

      const countResult =
        warehouseId && productId
          ? yield* sql`SELECT count(*)::int as total FROM read_model.inventory_ledger WHERE warehouse_id = ${warehouseId} AND product_id = ${productId}`
          : warehouseId
            ? yield* sql`SELECT count(*)::int as total FROM read_model.inventory_ledger WHERE warehouse_id = ${warehouseId}`
            : yield* sql`SELECT count(*)::int as total FROM read_model.inventory_ledger`

      const total = countResult[0]?.total ?? 0
      return yield* jsonResponse({ items, total }, 200)
    }).pipe(Effect.catchAll(handleError)),
)
