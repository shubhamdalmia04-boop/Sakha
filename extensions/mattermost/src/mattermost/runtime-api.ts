// Mattermost API module exposes the plugin public contract.
export type {
  BaseProbeResult,
  ChannelAccountSnapshot,
  ChannelDirectoryEntry,
  ChatType,
  HistoryEntry,
  SakhaConfig,
  SakhaPluginApi,
  ReplyPayload,
} from "sakha/plugin-sdk/core";
export type { RuntimeEnv } from "sakha/plugin-sdk/runtime";
export { buildAgentMediaPayload } from "sakha/plugin-sdk/agent-media-payload";
export { resolveAllowlistMatchSimple } from "sakha/plugin-sdk/allow-from";
export { logInboundDrop } from "sakha/plugin-sdk/channel-inbound";
export { createChannelPairingController } from "sakha/plugin-sdk/channel-pairing";
export { createChannelMessageReplyPipeline } from "sakha/plugin-sdk/channel-outbound";
export { logTypingFailure } from "sakha/plugin-sdk/channel-feedback";
export {
  listSkillCommandsForAgents,
  resolveControlCommandGate,
} from "sakha/plugin-sdk/command-auth-native";
export { buildModelsProviderData } from "sakha/plugin-sdk/models-provider-runtime";
export { isDangerousNameMatchingEnabled } from "sakha/plugin-sdk/dangerous-name-runtime";
export {
  resolveAllowlistProviderRuntimeGroupPolicy,
  resolveDefaultGroupPolicy,
  warnMissingProviderGroupPolicyFallbackOnce,
} from "sakha/plugin-sdk/runtime-group-policy";
export { resolveChannelMediaMaxBytes } from "sakha/plugin-sdk/media-runtime";
export { loadOutboundMediaFromUrl } from "sakha/plugin-sdk/outbound-media";
// Legacy map-helper exports stay for older plugin consumers. New message-turn
// code should use createChannelHistoryWindow.
export {
  DEFAULT_GROUP_HISTORY_LIMIT,
  createChannelHistoryWindow,
  buildInboundHistoryFromMap,
  buildPendingHistoryContextFromMap,
  recordPendingHistoryEntryIfEnabled,
} from "sakha/plugin-sdk/reply-history";
export { registerPluginHttpRoute } from "sakha/plugin-sdk/webhook-targets";
export {
  isRequestBodyLimitError,
  readRequestBodyWithLimit,
} from "sakha/plugin-sdk/webhook-ingress";
export {
  isTrustedProxyAddress,
  parseStrictPositiveInteger,
  resolveClientIp,
} from "sakha/plugin-sdk/core";
export { parseTcpPort } from "sakha/plugin-sdk/number-runtime";
