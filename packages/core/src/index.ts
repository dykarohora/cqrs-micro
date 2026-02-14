// shared
export { fold } from './shared/decider.js'
export type { Decider } from './shared/decider.js'
export type { DomainEvent, EventMetadata } from './shared/domain-event.js'
export { wrapEvents, unwrapEnvelopeEvolve } from './shared/event-envelope.js'
export type { StoredEvent } from './shared/event-envelope.js'
export {
  AggregateNotFoundError,
  ConcurrencyError,
  InvalidStateTransitionError,
  BusinessRuleViolationError,
} from './shared/errors.js'
export type { DomainError } from './shared/errors.js'
export { generateId } from './shared/id.js'
export { forOrder, forInvoice, forInventory } from './shared/stream-id.js'

// order
export * as Order from './order/order.js'
export * as OrderCommands from './order/commands.js'
export * as OrderEvents from './order/events.js'
export * as OrderErrors from './order/errors.js'

// invoice
export * as Invoice from './invoice/invoice.js'
export * as InvoiceCommands from './invoice/commands.js'
export * as InvoiceEvents from './invoice/events.js'
export * as InvoiceErrors from './invoice/errors.js'

// inventory
export * as Inventory from './inventory/inventory.js'
export * as InventoryCommands from './inventory/commands.js'
export * as InventoryEvents from './inventory/events.js'
export * as InventoryErrors from './inventory/errors.js'
