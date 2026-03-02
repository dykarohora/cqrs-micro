import { CqrsApi } from '@cqrs-micro/contracts'
import { HttpApiBuilder } from '@effect/platform'
import { receiveStockHandler } from './inventory-commands/receive-stock.js'
import { releaseStockHandler } from './inventory-commands/release-stock.js'
import { reserveStockHandler } from './inventory-commands/reserve-stock.js'
import { shipStockHandler } from './inventory-commands/ship-stock.js'
import { listAvailabilityHandler } from './inventory-queries/list-availability.js'
import { listInventoryLedgerHandler } from './inventory-queries/list-inventory-ledger.js'

export const inventoryCommandsGroupLive = HttpApiBuilder.group(CqrsApi, 'inventoryCommands', (handlers: any) : any =>
  handlers
    .handle('receiveStock', receiveStockHandler)
    .handle('reserveStock', reserveStockHandler)
    .handle('releaseStock', releaseStockHandler)
    .handle('shipStock', shipStockHandler),
)

export const inventoryQueriesGroupLive = HttpApiBuilder.group(CqrsApi, 'inventoryQueries', (handlers: any) : any =>
  handlers
    .handle('listAvailability', listAvailabilityHandler)
    .handle('listInventoryLedger', listInventoryLedgerHandler),
)
