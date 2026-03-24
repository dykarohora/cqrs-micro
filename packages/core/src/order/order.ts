import { Effect } from 'effect'
import type { OrderCommand } from './commands.js'
import type { OrderError } from './errors.js'
import {
  NoLinesError,
  OrderAlreadyCreatedError,
  OrderNotCancellableError,
  OrderNotConfirmedError,
  OrderNotDraftError,
} from './errors.js'
import type { OrderEvent } from './events.js'
import { OrderCancelled, OrderConfirmed, OrderCreated, OrderLineAdded, OrderShipped } from './events.js'

/** 注文の状態種別。 */
export type OrderStatus = 'Initial' | 'Draft' | 'Confirmed' | 'Shipped' | 'Cancelled'

/** 注文明細。 */
export interface OrderLine {
  readonly lineId: string
  readonly productId: string
  readonly productName: string
  readonly quantity: number
  readonly unitPrice: number
}

/** 注文集約の状態。 */
export interface OrderState {
  readonly id: string
  readonly customerId: string
  readonly orderNumber: string
  readonly status: OrderStatus
  readonly lines: readonly OrderLine[]
  readonly confirmedAt: string | null
  readonly shippedAt: string | null
  readonly cancelledAt: string | null
  readonly trackingNumber: string | null
  readonly cancellationReason: string | null
}

/** 注文集約の初期状態。 */
export const initialState: OrderState = {
  id: '',
  customerId: '',
  orderNumber: '',
  status: 'Initial',
  lines: [],
  confirmedAt: null,
  shippedAt: null,
  cancelledAt: null,
  trackingNumber: null,
  cancellationReason: null,
}

/** 注文コマンドを評価して新しいイベントを決定する。 */
export const decide = (command: OrderCommand, state: OrderState): Effect.Effect<readonly OrderEvent[], OrderError> => {
  switch (command._tag) {
    case 'CreateOrder':
      if (state.status !== 'Initial') {
        return Effect.fail(new OrderAlreadyCreatedError({ orderId: state.id }))
      }
      return Effect.succeed([
        new OrderCreated({
          orderId: command.orderId,
          customerId: command.customerId,
          orderNumber: command.orderNumber,
        }),
      ])
    case 'AddLine':
      if (state.status !== 'Draft') {
        return Effect.fail(new OrderNotDraftError({ status: state.status, action: 'addLine' }))
      }
      return Effect.succeed([
        new OrderLineAdded({
          lineId: command.lineId,
          productId: command.productId,
          productName: command.productName,
          quantity: command.quantity,
          unitPrice: command.unitPrice,
        }),
      ])
    case 'Confirm':
      if (state.status !== 'Draft') {
        return Effect.fail(new OrderNotDraftError({ status: state.status, action: 'confirm' }))
      }
      if (state.lines.length === 0) {
        return Effect.fail(new NoLinesError({}))
      }
      return Effect.succeed([new OrderConfirmed({ confirmedAt: new Date().toISOString() })])
    case 'Ship':
      if (state.status !== 'Confirmed') {
        return Effect.fail(new OrderNotConfirmedError({ status: state.status }))
      }
      return Effect.succeed([
        new OrderShipped({ shippedAt: new Date().toISOString(), trackingNumber: command.trackingNumber }),
      ])
    case 'Cancel':
      if (state.status !== 'Draft' && state.status !== 'Confirmed') {
        return Effect.fail(new OrderNotCancellableError({ status: state.status }))
      }
      return Effect.succeed([new OrderCancelled({ cancelledAt: new Date().toISOString(), reason: command.reason })])
  }
}

/** 注文イベントを状態へ反映する。 */
export const evolve = (state: OrderState, event: OrderEvent): OrderState => {
  switch (event._tag) {
    case 'OrderCreated':
      return {
        ...state,
        id: event.orderId,
        customerId: event.customerId,
        orderNumber: event.orderNumber,
        status: 'Draft',
      }
    case 'OrderLineAdded':
      return {
        ...state,
        lines: [
          ...state.lines,
          {
            lineId: event.lineId,
            productId: event.productId,
            productName: event.productName,
            quantity: event.quantity,
            unitPrice: event.unitPrice,
          },
        ],
      }
    case 'OrderConfirmed':
      return { ...state, status: 'Confirmed', confirmedAt: event.confirmedAt }
    case 'OrderShipped':
      return { ...state, status: 'Shipped', shippedAt: event.shippedAt, trackingNumber: event.trackingNumber }
    case 'OrderCancelled':
      return { ...state, status: 'Cancelled', cancelledAt: event.cancelledAt, cancellationReason: event.reason }
  }
}
