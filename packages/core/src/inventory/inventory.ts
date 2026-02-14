import { Effect } from 'effect'
import { InsufficientStockError, ReleaseExceedsReservedError, ShipExceedsReservedError } from './errors.js'
import type { InventoryCommand } from './commands.js'
import { ReceiveStock, Release, Reserve, ShipStock } from './commands.js'
import type { InventoryEvent } from './events.js'
import { StockReceived, StockReleased, StockReserved, StockShipped } from './events.js'

export interface InventoryState {
  readonly warehouseId: string
  readonly productId: string
  readonly quantityOnHand: number
  readonly quantityReserved: number
}

export const initialState: InventoryState = {
  warehouseId: '',
  productId: '',
  quantityOnHand: 0,
  quantityReserved: 0,
}

export const available = (state: InventoryState): number => state.quantityOnHand - state.quantityReserved

export function decide(command: ReceiveStock, state: InventoryState): Effect.Effect<readonly InventoryEvent[]>
export function decide(
  command: Reserve,
  state: InventoryState,
): Effect.Effect<readonly InventoryEvent[], InsufficientStockError>
export function decide(
  command: Release,
  state: InventoryState,
): Effect.Effect<readonly InventoryEvent[], ReleaseExceedsReservedError>
export function decide(
  command: ShipStock,
  state: InventoryState,
): Effect.Effect<readonly InventoryEvent[], ShipExceedsReservedError>
export function decide(
  command: InventoryCommand,
  state: InventoryState,
): Effect.Effect<
  readonly InventoryEvent[],
  InsufficientStockError | ReleaseExceedsReservedError | ShipExceedsReservedError
> {
  switch (command._tag) {
    case 'ReceiveStock':
      return Effect.succeed([
        new StockReceived({
          warehouseId: command.warehouseId,
          productId: command.productId,
          quantity: command.quantity,
          reference: command.reference,
        }),
      ])
    case 'Reserve':
      if (available(state) < command.quantity) {
        return Effect.fail(new InsufficientStockError({ available: available(state), requested: command.quantity }))
      }
      return Effect.succeed([new StockReserved({ orderId: command.orderId, quantity: command.quantity })])
    case 'Release':
      if (state.quantityReserved < command.quantity) {
        return Effect.fail(
          new ReleaseExceedsReservedError({ reserved: state.quantityReserved, requested: command.quantity }),
        )
      }
      return Effect.succeed([
        new StockReleased({ orderId: command.orderId, quantity: command.quantity, reason: command.reason }),
      ])
    case 'ShipStock':
      if (state.quantityReserved < command.quantity) {
        return Effect.fail(
          new ShipExceedsReservedError({ reserved: state.quantityReserved, requested: command.quantity }),
        )
      }
      return Effect.succeed([new StockShipped({ orderId: command.orderId, quantity: command.quantity })])
  }
}

export const evolve = (state: InventoryState, event: InventoryEvent): InventoryState => {
  switch (event._tag) {
    case 'StockReceived':
      return {
        ...state,
        warehouseId: event.warehouseId,
        productId: event.productId,
        quantityOnHand: state.quantityOnHand + event.quantity,
      }
    case 'StockReserved':
      return { ...state, quantityReserved: state.quantityReserved + event.quantity }
    case 'StockReleased':
      return { ...state, quantityReserved: state.quantityReserved - event.quantity }
    case 'StockShipped':
      return {
        ...state,
        quantityOnHand: state.quantityOnHand - event.quantity,
        quantityReserved: state.quantityReserved - event.quantity,
      }
  }
}
