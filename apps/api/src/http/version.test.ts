import { Effect } from 'effect'
import { describe, expect, it } from 'vitest'
import {
  etagHeader,
  InvalidIfMatchError,
  parseIfMatchHeader,
  requireIfMatchHeader,
  VersionRequiredError,
} from './version.js'

describe('etagHeader', () => {
  it('バージョン番号を weak ETag 形式に変換する', () => {
    expect(etagHeader(5)).toBe('W/"v5"')
  })

  it('バージョン 0 を変換する', () => {
    expect(etagHeader(0)).toBe('W/"v0"')
  })
})

describe('parseIfMatchHeader', () => {
  it('W/"v5" → 5', () => {
    const version = Effect.runSync(parseIfMatchHeader('W/"v5"'))
    expect(version).toBe(5)
  })

  it('"5" → 5', () => {
    const version = Effect.runSync(parseIfMatchHeader('"5"'))
    expect(version).toBe(5)
  })

  it('"v3" → 3', () => {
    const version = Effect.runSync(parseIfMatchHeader('"v3"'))
    expect(version).toBe(3)
  })

  it('不正な形式は InvalidIfMatchError', () => {
    const error = Effect.runSync(Effect.flip(parseIfMatchHeader('invalid')))
    expect(error).toBeInstanceOf(InvalidIfMatchError)
  })

  it('undefined は InvalidIfMatchError', () => {
    const error = Effect.runSync(Effect.flip(parseIfMatchHeader(undefined)))
    expect(error).toBeInstanceOf(InvalidIfMatchError)
  })

  it('空文字列は InvalidIfMatchError', () => {
    const error = Effect.runSync(Effect.flip(parseIfMatchHeader('')))
    expect(error).toBeInstanceOf(InvalidIfMatchError)
  })
})

describe('VersionRequiredError', () => {
  it('_tag が VersionRequiredError である', () => {
    const error = new VersionRequiredError()
    expect(error._tag).toBe('VersionRequiredError')
  })
})

describe('requireIfMatchHeader', () => {
  it('ヘッダが無ければ VersionRequiredError', () => {
    const error = Effect.runSync(Effect.flip(requireIfMatchHeader(undefined)))
    expect(error._tag).toBe('VersionRequiredError')
  })

  it('ヘッダ形式が不正なら InvalidIfMatchError', () => {
    const error = Effect.runSync(Effect.flip(requireIfMatchHeader('invalid')))
    expect(error).toBeInstanceOf(InvalidIfMatchError)
  })

  it('ヘッダ形式が正しければ version を返す', () => {
    const version = Effect.runSync(requireIfMatchHeader('W/"v7"'))
    expect(version).toBe(7)
  })
})
