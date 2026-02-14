import { Schema } from 'effect'

export class CreateOrder extends Schema.TaggedClass<CreateOrder>()('CreateOrder', {
  orderId: Schema.String,
  customerId: Schema.String,
  orderNumber: Schema.String,
}) {}

export class AddLine extends Schema.TaggedClass<AddLine>()('AddLine', {
  lineId: Schema.String,
  productId: Schema.String,
  productName: Schema.String,
  quantity: Schema.Number.pipe(Schema.int(), Schema.greaterThan(0)),
  unitPrice: Schema.Number.pipe(Schema.greaterThanOrEqualTo(0)),
}) {}

export class Confirm extends Schema.TaggedClass<Confirm>()('Confirm', {}) {}

export class Ship extends Schema.TaggedClass<Ship>()('Ship', {
  trackingNumber: Schema.String,
}) {}

export class Cancel extends Schema.TaggedClass<Cancel>()('Cancel', {
  reason: Schema.String,
}) {}

export type OrderCommand = CreateOrder | AddLine | Confirm | Ship | Cancel

export const OrderCommandSchema = Schema.Union(CreateOrder, AddLine, Confirm, Ship, Cancel)
