import { Data } from 'effect'

export class VersionRequiredError extends Data.TaggedError('VersionRequiredError')<{}> {}

export class PreconditionFailedError extends Data.TaggedError('PreconditionFailedError')<{
  readonly expected: number
  readonly actual: number
}> {}

export const etagHeader = (version: number): string => `W/"v${version}"`

export const parseIfMatch = (header: string | undefined): number | undefined => {
  if (!header) return undefined
  // W/"v5" or "v5" or "5"
  const match = header.match(/^(?:W\/)?"v?(\d+)"$/)
  if (!match) return undefined
  return Number(match[1])
}
