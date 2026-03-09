import { Effect } from 'effect'
import type { InventoryCommand, ReceiveStock, Release, Reserve, ShipStock } from './commands.js'
import { InsufficientStockError, ReleaseExceedsReservedError, ShipExceedsReservedError } from './errors.js'
import type { InventoryEvent } from './events.js'
import { StockReceived, StockReleased, StockReserved, StockShipped } from './events.js'

/** 在庫集約の状態。 */
export interface InventoryState {
  readonly warehouseId: string
  readonly productId: string
  readonly quantityOnHand: number
  readonly quantityReserved: number
}

/** 在庫集約の初期状態。 */
export const initialState: InventoryState = {
  warehouseId: '',
  productId: '',
  quantityOnHand: 0,
  quantityReserved: 0,
}

/** 利用可能在庫（onHand - reserved）を返す。 */
export const available = (state: InventoryState): number => state.quantityOnHand - state.quantityReserved

// biome-ignore format: _
/** 在庫コマンドを評価して新しいイベントを決定する。 */
export function decide(
  command: ReceiveStock, 
  state: InventoryState
): Effect.Effect<readonly InventoryEvent[]>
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
    case 'Reserve': {
      if (available(state) < command.quantity) {
        return Effect.fail(new InsufficientStockError({ available: available(state), requested: command.quantity }))
      }

      return Effect.succeed([new StockReserved({ orderId: command.orderId, quantity: command.quantity })])
    }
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
    default:
      return Effect.dieMessage(`${command satisfies never}`)
  }
}

export const decideReceiveStock = (
  command: ReceiveStock,
  state: InventoryState,
): Effect.Effect<readonly InventoryEvent[]> => decide(command, state)

export const decideReserve = (
  command: Reserve,
  state: InventoryState,
): Effect.Effect<readonly InventoryEvent[], InsufficientStockError> => decide(command, state)

export const decideRelease = (
  command: Release,
  state: InventoryState,
): Effect.Effect<readonly InventoryEvent[], ReleaseExceedsReservedError> => decide(command, state)

export const decideShipStock = (
  command: ShipStock,
  state: InventoryState,
): Effect.Effect<readonly InventoryEvent[], ShipExceedsReservedError> => decide(command, state)

/** 在庫イベントを状態へ反映する。 */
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
    default:
      throw new Error(`invalid event data: ${event satisfies never}`)
  }
}
