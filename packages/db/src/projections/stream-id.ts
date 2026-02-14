import { Data } from 'effect'

export class InvalidStreamIdError extends Data.TaggedError('InvalidStreamIdError')<{
  readonly streamId: string
  readonly expectedPrefix: string
}> {}

const parseByPrefix = (streamId: string, expectedPrefix: string): string => {
  if (!streamId.startsWith(expectedPrefix)) {
    throw new InvalidStreamIdError({ streamId, expectedPrefix })
  }
  const id = streamId.slice(expectedPrefix.length)
  if (id.length === 0) {
    throw new InvalidStreamIdError({ streamId, expectedPrefix })
  }
  return id
}

export const parseOrderId = (streamId: string): string => parseByPrefix(streamId, 'Order-')

export const parseInvoiceId = (streamId: string): string => parseByPrefix(streamId, 'Invoice-')

export const parseInventoryParts = (
  streamId: string,
): { readonly warehouseId: string; readonly productId: string } => {
  const rest = parseByPrefix(streamId, 'Inventory-')
  const firstDash = rest.indexOf('-')
  if (firstDash <= 0 || firstDash === rest.length - 1) {
    throw new InvalidStreamIdError({ streamId, expectedPrefix: 'Inventory-{warehouseId}-{productId}' })
  }
  return {
    warehouseId: rest.slice(0, firstDash),
    productId: rest.slice(firstDash + 1),
  }
}

