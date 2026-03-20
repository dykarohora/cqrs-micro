import { Data } from 'effect'

export class UnsupportedMessageFormatError extends Data.TaggedError('UnsupportedMessageFormatError')<{
  readonly reason: string
}> {
  get message(): string {
    return `Unsupported message format: ${this.reason}`
  }
}
