import * as PgClient from '@effect/sql-pg/PgClient'
import { Config, Redacted } from 'effect'

export const PgClientLive = PgClient.layerConfig({
  host: Config.string('PG_HOST').pipe(Config.withDefault('localhost')),
  port: Config.number('PG_PORT').pipe(Config.withDefault(5432)),
  database: Config.string('PG_DATABASE').pipe(Config.withDefault('cqrs_micro')),
  username: Config.string('PG_USER').pipe(Config.withDefault('postgres')),
  password: Config.map(
    Config.string('PG_PASSWORD').pipe(Config.withDefault('postgres')),
    Redacted.make,
  ),
})
