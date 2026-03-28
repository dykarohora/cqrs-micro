import { CqrsApi, InventoryItem, NotFoundError } from '@cqrs-micro/contracts'
import { HttpApiBuilder } from '@effect/platform'
import * as Headers from '@effect/platform/Headers'
import * as HttpServerResponse from '@effect/platform/HttpServerResponse'
import { SqlClient, SqlSchema } from '@effect/sql'
import { Effect, Option, Schema } from 'effect'
import { etagHeader } from '../../http/version.js'

export const listAvailabilityHandler = HttpApiBuilder.handler(
  CqrsApi,
  'inventoryQueries',
  'listAvailability',
  ({ urlParams }) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient
      const warehouseId = urlParams.warehouseId
      const productId = urlParams.productId

      const queryItem = SqlSchema.findOne({
        Request: Schema.Struct({ warehouseId: Schema.String, productId: Schema.String }),
        Result: InventoryItem,
        execute: ({ warehouseId, productId }) => sql`
          SELECT * FROM read_model.inventory_items
          WHERE warehouse_id = ${warehouseId} AND product_id = ${productId}
        `,
      })

      const queryItems = SqlSchema.findAll({
        Request: Schema.Struct({
          warehouseId: Schema.optional(Schema.String),
          productId: Schema.optional(Schema.String),
        }),
        Result: InventoryItem,
        execute: ({ warehouseId, productId }) =>
          warehouseId
            ? sql`SELECT * FROM read_model.inventory_items WHERE warehouse_id = ${warehouseId} ORDER BY product_id`
            : productId
              ? sql`SELECT * FROM read_model.inventory_items WHERE product_id = ${productId} ORDER BY warehouse_id`
              : sql`SELECT * FROM read_model.inventory_items ORDER BY warehouse_id, product_id`,
      })

      if (warehouseId && productId) {
        const maybeItem = yield* queryItem({ warehouseId, productId })
        if (Option.isNone(maybeItem)) {
          return yield* Effect.fail(new NotFoundError())
        }
        const item = maybeItem.value
        return yield* HttpServerResponse.json(item, {
          status: 200,
          headers: Headers.fromInput({ etag: etagHeader(item.version) }),
        })
      }

      const items = yield* queryItems({ warehouseId, productId })
      return { items, total: items.length }
    }).pipe(
      Effect.catchTag('SqlError', (e) => Effect.die(e)),
      Effect.catchTag('ParseError', (e) => Effect.die(e)),
      Effect.catchTag('HttpBodyError', (e) => Effect.die(e)),
    ),
)
