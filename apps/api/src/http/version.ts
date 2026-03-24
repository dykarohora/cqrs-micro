import { Data, Effect } from 'effect'

// biome-ignore lint: タグ付きエラー型
export class VersionRequiredError extends Data.TaggedError('VersionRequiredError')<{}> {}
// biome-ignore lint: タグ付きエラー型
export class InvalidIfMatchError extends Data.TaggedError('InvalidIfMatchError')<{}> {}

export const etagHeader = (version: number): string => `W/"v${version}"`

const parseIfMatch = (header: string | undefined): number | undefined => {
  if (!header) {
    return undefined
  }
  // W/"v5" or "v5" or "5"
  const match = header.match(/^(?:W\/)?"v?(\d+)"$/)
  if (!match) {
    return undefined
  }
  return Number(match[1])
}

export const parseIfMatchHeader = (header: string | undefined): Effect.Effect<number, InvalidIfMatchError> => {
  if (!header) {
    return Effect.fail(new InvalidIfMatchError())
  }
  const version = parseIfMatch(header)
  if (version === undefined) {
    return Effect.fail(new InvalidIfMatchError())
  }
  return Effect.succeed(version)
}

export const requireIfMatchHeader = (
  header: string | undefined,
): Effect.Effect<number, VersionRequiredError | InvalidIfMatchError> => {
  if (!header) {
    return Effect.fail(new VersionRequiredError())
  }
  return parseIfMatchHeader(header)
}
