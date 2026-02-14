export type { ReceivedMessage } from './received-message.js'
export type { DlqPayload, DlqPublisher } from './dlq.js'
export {
  DEFAULT_MAX_ATTEMPTS,
  handleMessage,
  type HandleMessageOptions,
  UnknownProjectorError,
  ProjectionOrderError,
  selectProjector,
  createSqlProjectionApplier,
} from './message-handler.js'
