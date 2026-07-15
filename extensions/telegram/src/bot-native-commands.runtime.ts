// Telegram plugin module implements bot native commands behavior.
export {
  ensureConfiguredBindingRouteReady,
  recordInboundSessionMetaSafe,
} from "sakha/plugin-sdk/conversation-runtime";
export { getAgentScopedMediaLocalRoots } from "sakha/plugin-sdk/media-runtime";
export {
  executePluginCommand,
  getPluginCommandSpecs,
  matchPluginCommand,
} from "sakha/plugin-sdk/plugin-runtime";
export { finalizeInboundContext, resolveChunkMode } from "sakha/plugin-sdk/reply-dispatch-runtime";
export { resolveThreadSessionKeys } from "sakha/plugin-sdk/routing";
export { getSessionEntry } from "sakha/plugin-sdk/session-store-runtime";
