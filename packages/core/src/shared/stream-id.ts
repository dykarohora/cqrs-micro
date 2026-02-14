export const forOrder = (orderId: string): string => `Order-${orderId}`

export const forInvoice = (invoiceId: string): string => `Invoice-${invoiceId}`

export const forInventory = (warehouseId: string, productId: string): string =>
  `Inventory-${warehouseId}-${productId}`
