// Private runtime barrel for the bundled Microsoft Teams extension.
// Keep this barrel thin and aligned with the local extension surface.

export { DEFAULT_ACCOUNT_ID } from "sakha/plugin-sdk/account-id";
export type { AllowlistMatch } from "sakha/plugin-sdk/allow-from";
export {
  mergeAllowlist,
  resolveAllowlistMatchSimple,
  summarizeMapping,
} from "sakha/plugin-sdk/allow-from";
export type {
  BaseProbeResult,
  ChannelDirectoryEntry,
  ChannelGroupContext,
  ChannelMessageActionName,
  ChannelOutboundAdapter,
} from "sakha/plugin-sdk/channel-contract";
export type { ChannelPlugin } from "sakha/plugin-sdk/channel-core";
export { logTypingFailure } from "sakha/plugin-sdk/channel-outbound";
export { createChannelPairingController } from "sakha/plugin-sdk/channel-pairing";
export { resolveToolsBySender } from "sakha/plugin-sdk/channel-policy";
export { createChannelMessageReplyPipeline } from "sakha/plugin-sdk/channel-outbound";
export {
  PAIRING_APPROVED_MESSAGE,
  buildProbeChannelStatusSummary,
  createDefaultChannelRuntimeState,
} from "sakha/plugin-sdk/channel-status";
export {
  buildChannelKeyCandidates,
  normalizeChannelSlug,
  resolveChannelEntryMatchWithFallback,
  resolveNestedAllowlistDecision,
} from "sakha/plugin-sdk/channel-targets";
export type {
  GroupPolicy,
  GroupToolPolicyConfig,
  MSTeamsChannelConfig,
  MSTeamsCloudName,
  MSTeamsConfig,
  MSTeamsReplyStyle,
  MSTeamsTeamConfig,
  MarkdownTableMode,
  SakhaConfig,
} from "sakha/plugin-sdk/config-contracts";
export { isDangerousNameMatchingEnabled } from "sakha/plugin-sdk/dangerous-name-runtime";
export { resolveDefaultGroupPolicy } from "sakha/plugin-sdk/runtime-group-policy";
export { withFileLock } from "sakha/plugin-sdk/file-lock";
export { keepHttpServerTaskAlive } from "sakha/plugin-sdk/channel-outbound";
export {
  detectMime,
  extensionForMime,
  extractOriginalFilename,
  getFileExtension,
  resolveChannelMediaMaxBytes,
} from "sakha/plugin-sdk/media-runtime";
export { dispatchReplyFromConfigWithSettledDispatcher } from "sakha/plugin-sdk/channel-inbound";
export { loadOutboundMediaFromUrl } from "sakha/plugin-sdk/outbound-media";
export { buildMediaPayload } from "sakha/plugin-sdk/reply-payload";
export type { ReplyPayload } from "sakha/plugin-sdk/reply-payload";
export type { PluginRuntime } from "sakha/plugin-sdk/runtime-store";
export type { RuntimeEnv } from "sakha/plugin-sdk/runtime";
export type { SsrFPolicy } from "sakha/plugin-sdk/ssrf-runtime";
export { fetchWithSsrFGuard } from "sakha/plugin-sdk/ssrf-runtime";
export { normalizeStringEntries } from "sakha/plugin-sdk/string-normalization-runtime";
export { chunkTextForOutbound } from "sakha/plugin-sdk/text-chunking";
export { DEFAULT_WEBHOOK_MAX_BODY_BYTES } from "sakha/plugin-sdk/webhook-ingress";
export { setMSTeamsRuntime } from "./src/runtime.js";
