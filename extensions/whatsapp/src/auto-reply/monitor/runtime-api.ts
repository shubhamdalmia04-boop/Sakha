// Whatsapp API module exposes the plugin public contract.
export { resolveIdentityNamePrefix } from "sakha/plugin-sdk/agent-runtime";
export { formatInboundEnvelope } from "sakha/plugin-sdk/channel-inbound";
export { resolveInboundSessionEnvelopeContext } from "sakha/plugin-sdk/channel-inbound";
export { toLocationContext } from "sakha/plugin-sdk/channel-inbound";
export {
  createChannelMessageReplyPipeline,
  resolveChannelMessageSourceReplyDeliveryMode,
} from "sakha/plugin-sdk/channel-outbound";
export {
  isControlCommandMessage,
  shouldComputeCommandAuthorized,
} from "sakha/plugin-sdk/command-detection";
export { resolveChannelContextVisibilityMode } from "../config.runtime.js";
export { getAgentScopedMediaLocalRoots } from "sakha/plugin-sdk/media-runtime";
export type LoadConfigFn = typeof import("../config.runtime.js").getRuntimeConfig;
export { buildHistoryContextFromEntries, type HistoryEntry } from "sakha/plugin-sdk/reply-history";
export { resolveSendableOutboundReplyParts } from "sakha/plugin-sdk/reply-payload";
export {
  dispatchReplyWithBufferedBlockDispatcher,
  finalizeInboundContext,
  resolveChunkMode,
  resolveTextChunkLimit,
  type getReplyFromConfig,
  type ReplyPayload,
} from "sakha/plugin-sdk/reply-runtime";
export {
  resolveInboundLastRouteSessionKey,
  type resolveAgentRoute,
} from "sakha/plugin-sdk/routing";
export { logVerbose, shouldLogVerbose, type getChildLogger } from "sakha/plugin-sdk/runtime-env";
export { resolvePinnedMainDmOwnerFromAllowlist } from "sakha/plugin-sdk/security-runtime";
export { resolveMarkdownTableMode } from "sakha/plugin-sdk/markdown-table-runtime";
export { jidToE164, normalizeE164 } from "../../text-runtime.js";
