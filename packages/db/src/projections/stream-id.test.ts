import { describe, expect, it } from 'vitest'
import { parseInventoryParts, parseInvoiceId, parseOrderId } from './stream-id.js'

describe('stream-id parser', () : any => {
  it('Order streamId を正しく解析する', () : any => {
    expect(parseOrderId('Order-o-1')).toBe('o-1')
  })

  it('Invoice streamId を正しく解析する', () : any => {
    expect(parseInvoiceId('Invoice-inv-1')).toBe('inv-1')
  })

  it('Inventory streamId を正しく解析する', () : any => {
    expect(parseInventoryParts('Inventory-wh1-p1')).toEqual({
      warehouseId: 'wh1',
      productId: 'p1',
    })
  })

  it('不正な streamId で失敗する', () : any => {
    expect(() : any => parseOrderId('Order-')).toThrow()
    expect(() : any => parseInvoiceId('Invoice-')).toThrow()
    expect(() : any => parseInventoryParts('Inventory-onlyonepart')).toThrow()
  })
})
