import { Effect } from 'effect'
import { describe, expect, it } from 'vitest'
import {
  parseIfMatch,
  etagHeader,
  VersionRequiredError,
  InvalidIfMatchError,
  requireIfMatchHeader,
} from './version.js'

describe('etagHeader', () : any => {
  it('バージョン番号を weak ETag 形式に変換する', () : any => {
    expect(etagHeader(5)).toBe('W/"v5"')
  })

  it('バージョン 0 を変換する', () : any => {
    expect(etagHeader(0)).toBe('W/"v0"')
  })
})

describe('parseIfMatch', () : any => {
  it('W/"v5" → 5', () : any => {
    expect(parseIfMatch('W/"v5"')).toBe(5)
  })

  it('"5" → 5', () : any => {
    expect(parseIfMatch('"5"')).toBe(5)
  })

  it('"v3" → 3', () : any => {
    expect(parseIfMatch('"v3"')).toBe(3)
  })

  it('不正な形式は undefined を返す', () : any => {
    expect(parseIfMatch('invalid')).toBeUndefined()
  })

  it('undefined は undefined を返す', () : any => {
    expect(parseIfMatch(undefined)).toBeUndefined()
  })

  it('空文字列は undefined を返す', () : any => {
    expect(parseIfMatch('')).toBeUndefined()
  })
})

describe('VersionRequiredError', () : any => {
  it('_tag が VersionRequiredError である', () : any => {
    const error = new VersionRequiredError()
    expect(error._tag).toBe('VersionRequiredError')
  })
})

describe('requireIfMatchHeader', () : any => {
  it('ヘッダが無ければ VersionRequiredError', () : any => {
    const error = Effect.runSync(Effect.flip(requireIfMatchHeader(undefined)))
    expect(error._tag).toBe('VersionRequiredError')
  })

  it('ヘッダ形式が不正なら InvalidIfMatchError', () : any => {
    const error = Effect.runSync(Effect.flip(requireIfMatchHeader('invalid')))
    expect(error).toBeInstanceOf(InvalidIfMatchError)
  })

  it('ヘッダ形式が正しければ version を返す', () : any => {
    const version = Effect.runSync(requireIfMatchHeader('W/"v7"'))
    expect(version).toBe(7)
  })
})
