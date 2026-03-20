import { CqrsApi } from '@cqrs-micro/contracts'
import { HttpApiBuilder } from '@effect/platform'
import * as Headers from '@effect/platform/Headers'
import * as SqlClient from '@effect/sql/SqlClient'
import { Effect } from 'effect'
import { handleError } from '../../http/error-handler.js'
import { etagHeader } from '../../http/version.js'
import { jsonResponse } from '../common.js'

export const listAvailabilityHandler = HttpApiBuilder.handler(
  CqrsApi,
  'inventoryQueries',
  'listAvailability',
  ({ urlParams }) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient
      const warehouseId = urlParams.warehouseId
      const productId = urlParams.productId

      if (warehouseId && productId) {
        const items = yield* sql`
          SELECT * FROM read_model.inventory_items
          WHERE warehouse_id = ${warehouseId} AND product_id = ${productId}
        `
        if (items.length === 0) {
          return yield* jsonResponse({ error: 'Not Found' }, 404)
        }
        const item = items[0]
        const version = item.version as number
        return yield* jsonResponse(item, 200, Headers.fromInput({ etag: etagHeader(version) }))
      }

      const items = warehouseId
        ? yield* sql`SELECT * FROM read_model.inventory_items WHERE warehouse_id = ${warehouseId} ORDER BY product_id`
        : productId
          ? yield* sql`SELECT * FROM read_model.inventory_items WHERE product_id = ${productId} ORDER BY warehouse_id`
          : yield* sql`SELECT * FROM read_model.inventory_items ORDER BY warehouse_id, product_id`

      return yield* jsonResponse({ items, total: items.length }, 200)
    }).pipe(Effect.catchAll(handleError)),
)
