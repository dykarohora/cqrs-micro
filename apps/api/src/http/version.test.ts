import { Effect } from 'effect'
import { describe, expect, it } from 'vitest'
import { parseIfMatch, etagHeader, VersionRequiredError } from './version.js'

describe('etagHeader', () => {
  it('バージョン番号を weak ETag 形式に変換する', () => {
    expect(etagHeader(5)).toBe('W/"v5"')
  })

  it('バージョン 0 を変換する', () => {
    expect(etagHeader(0)).toBe('W/"v0"')
  })
})

describe('parseIfMatch', () => {
  it('W/"v5" → 5', () => {
    expect(parseIfMatch('W/"v5"')).toBe(5)
  })

  it('"5" → 5', () => {
    expect(parseIfMatch('"5"')).toBe(5)
  })

  it('"v3" → 3', () => {
    expect(parseIfMatch('"v3"')).toBe(3)
  })

  it('不正な形式は undefined を返す', () => {
    expect(parseIfMatch('invalid')).toBeUndefined()
  })

  it('undefined は undefined を返す', () => {
    expect(parseIfMatch(undefined)).toBeUndefined()
  })

  it('空文字列は undefined を返す', () => {
    expect(parseIfMatch('')).toBeUndefined()
  })
})

describe('VersionRequiredError', () => {
  it('_tag が VersionRequiredError である', () => {
    const error = new VersionRequiredError()
    expect(error._tag).toBe('VersionRequiredError')
  })
})
