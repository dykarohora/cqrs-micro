/** 注文集約のストリームIDを生成する。 */
export const forOrder = (orderId: string): string => `Order-${orderId}`

/** 請求書集約のストリームIDを生成する。 */
export const forInvoice = (invoiceId: string): string => `Invoice-${invoiceId}`

/** 在庫集約のストリームIDを生成する。 */
export const forInventory = (warehouseId: string, productId: string): string =>
  `Inventory-${warehouseId}-${productId}`
