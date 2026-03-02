import { CqrsApi } from '@cqrs-micro/contracts'
import { HttpApiBuilder } from '@effect/platform'
import * as SqlClient from '@effect/sql/SqlClient'
import { Effect } from 'effect'
import { handleError } from '../../http/error-handler.js'
import { jsonResponse } from '../common.js'

export const listInvoicesHandler = HttpApiBuilder.handler(CqrsApi, 'invoicesQueries', 'listInvoices', ({ urlParams }: any) : any =>
  Effect.gen(function* () : any {
    const sql = yield* SqlClient.SqlClient
    const status = urlParams.status
    const limit = urlParams.limit ?? 20
    const offset = urlParams.offset ?? 0

    const items = status
      ? yield* sql`SELECT * FROM invoices WHERE status = ${status} ORDER BY created_at DESC LIMIT ${limit} OFFSET ${offset}`
      : yield* sql`SELECT * FROM invoices ORDER BY created_at DESC LIMIT ${limit} OFFSET ${offset}`

    const countResult = status
      ? yield* sql`SELECT count(*)::int as total FROM invoices WHERE status = ${status}`
      : yield* sql`SELECT count(*)::int as total FROM invoices`

    const total = countResult[0]?.total ?? 0
    return jsonResponse({ items, total }, 200)
  }).pipe(Effect.catchAll(handleError)),
)
