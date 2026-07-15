// Private runtime barrel for the bundled Mattermost extension.
// Keep this barrel thin and generic-only.

export type {
  BaseProbeResult,
  ChannelAccountSnapshot,
  ChannelDirectoryEntry,
  ChannelGroupContext,
  ChannelMessageActionName,
  ChannelPlugin,
  ChatType,
  HistoryEntry,
  SakhaConfig,
  SakhaPluginApi,
  PluginRuntime,
} from "sakha/plugin-sdk/core";
export type { RuntimeEnv } from "sakha/plugin-sdk/runtime";
export type { ReplyPayload } from "sakha/plugin-sdk/reply-runtime";
export type { ModelsProviderData } from "sakha/plugin-sdk/models-provider-runtime";
export type {
  BlockStreamingCoalesceConfig,
  DmPolicy,
  GroupPolicy,
} from "sakha/plugin-sdk/config-contracts";
export {
  DEFAULT_ACCOUNT_ID,
  buildChannelConfigSchema,
  createDedupeCache,
  parseStrictPositiveInteger,
  resolveClientIp,
  isTrustedProxyAddress,
} from "sakha/plugin-sdk/core";
export { buildComputedAccountStatusSnapshot } from "sakha/plugin-sdk/channel-status";
export { createAccountStatusSink } from "sakha/plugin-sdk/channel-outbound";
export { buildAgentMediaPayload } from "sakha/plugin-sdk/agent-media-payload";
export {
  listSkillCommandsForAgents,
  resolveControlCommandGate,
  resolveStoredModelOverride,
} from "sakha/plugin-sdk/command-auth-native";
export { buildModelsProviderData } from "sakha/plugin-sdk/models-provider-runtime";
export {
  GROUP_POLICY_BLOCKED_LABEL,
  resolveAllowlistProviderRuntimeGroupPolicy,
  resolveDefaultGroupPolicy,
  warnMissingProviderGroupPolicyFallbackOnce,
} from "sakha/plugin-sdk/runtime-group-policy";
export { isDangerousNameMatchingEnabled } from "sakha/plugin-sdk/dangerous-name-runtime";
export { resolveStorePath } from "sakha/plugin-sdk/session-store-runtime";
export { formatInboundFromLabel } from "sakha/plugin-sdk/channel-inbound";
export { logInboundDrop } from "sakha/plugin-sdk/channel-inbound";
export { createChannelPairingController } from "sakha/plugin-sdk/channel-pairing";
export { createChannelMessageReplyPipeline } from "sakha/plugin-sdk/channel-outbound";
export { logTypingFailure } from "sakha/plugin-sdk/channel-feedback";
export { loadOutboundMediaFromUrl } from "sakha/plugin-sdk/outbound-media";
export { rawDataToString } from "sakha/plugin-sdk/webhook-ingress";
export { chunkTextForOutbound } from "sakha/plugin-sdk/text-chunking";
// Legacy map-helper exports stay for older plugin consumers. New message-turn
// code should use createChannelHistoryWindow.
export {
  DEFAULT_GROUP_HISTORY_LIMIT,
  createChannelHistoryWindow,
  buildPendingHistoryContextFromMap,
  clearHistoryEntriesIfEnabled,
  recordPendingHistoryEntryIfEnabled,
} from "sakha/plugin-sdk/reply-history";
export { normalizeAccountId, resolveThreadSessionKeys } from "sakha/plugin-sdk/routing";
export { resolveAllowlistMatchSimple } from "sakha/plugin-sdk/allow-from";
export { registerPluginHttpRoute } from "sakha/plugin-sdk/webhook-targets";
export {
  isRequestBodyLimitError,
  readRequestBodyWithLimit,
} from "sakha/plugin-sdk/webhook-ingress";
export {
  applyAccountNameToChannelSection,
  applySetupAccountConfigPatch,
  migrateBaseNameToDefaultAccount,
} from "sakha/plugin-sdk/setup";
export {
  getAgentScopedMediaLocalRoots,
  resolveChannelMediaMaxBytes,
} from "sakha/plugin-sdk/media-runtime";
export { normalizeProviderId } from "sakha/plugin-sdk/provider-model-shared";
export { setMattermostRuntime } from "./src/runtime.js";
