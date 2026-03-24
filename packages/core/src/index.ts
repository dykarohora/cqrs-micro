// shared

export * as InventoryCommands from './inventory/commands.js'
export * as InventoryErrors from './inventory/errors.js'
export * as InventoryEvents from './inventory/events.js'
// inventory
export * as Inventory from './inventory/inventory.js'
export * as InvoiceCommands from './invoice/commands.js'
export * as InvoiceErrors from './invoice/errors.js'
export * as InvoiceEvents from './invoice/events.js'
// invoice
export * as Invoice from './invoice/invoice.js'
export * as OrderCommands from './order/commands.js'
export * as OrderErrors from './order/errors.js'
export * as OrderEvents from './order/events.js'
// order
export * as Order from './order/order.js'
export type { Decider } from './shared/decider.js'
export { fold } from './shared/decider.js'
export type { DomainEvent } from './shared/domain-event.js'
export { EventMetadata } from './shared/domain-event.js'
export type { DomainError } from './shared/errors.js'
export {
  AggregateNotFoundError,
  BusinessRuleViolationError,
  ConcurrencyError,
  InvalidStateTransitionError,
} from './shared/errors.js'
export { unwrapEnvelopeEvolve, wrapEvents } from './shared/event-envelope.js'
export { generateId } from './shared/id.js'
export { forInventory, forInvoice, forOrder } from './shared/stream-id.js'
