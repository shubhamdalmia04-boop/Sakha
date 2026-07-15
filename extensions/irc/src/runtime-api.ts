// Private runtime barrel for the bundled IRC extension.
// Keep this barrel thin and generic-only.

export type { BaseProbeResult } from "sakha/plugin-sdk/channel-contract";
export type { ChannelPlugin } from "sakha/plugin-sdk/channel-core";
export type { SakhaConfig } from "sakha/plugin-sdk/config-contracts";
export type { PluginRuntime } from "sakha/plugin-sdk/runtime-store";
export type { RuntimeEnv } from "sakha/plugin-sdk/runtime";
export type {
  BlockStreamingCoalesceConfig,
  DmConfig,
  DmPolicy,
  GroupPolicy,
  GroupToolPolicyBySenderConfig,
  GroupToolPolicyConfig,
  MarkdownConfig,
} from "sakha/plugin-sdk/config-contracts";
export type { OutboundReplyPayload } from "sakha/plugin-sdk/reply-payload";
export { DEFAULT_ACCOUNT_ID } from "sakha/plugin-sdk/account-id";
export { buildChannelConfigSchema } from "sakha/plugin-sdk/channel-config-primitives";
export {
  PAIRING_APPROVED_MESSAGE,
  buildBaseChannelStatusSummary,
} from "sakha/plugin-sdk/channel-status";
export { createChannelPairingController } from "sakha/plugin-sdk/channel-pairing";
export { createAccountStatusSink } from "sakha/plugin-sdk/channel-outbound";
export { resolveControlCommandGate } from "sakha/plugin-sdk/command-auth-native";
export { createChannelMessageReplyPipeline } from "sakha/plugin-sdk/channel-outbound";
export { chunkTextForOutbound } from "sakha/plugin-sdk/text-chunking";
export {
  deliverFormattedTextWithAttachments,
  formatTextWithAttachmentLinks,
  resolveOutboundMediaUrls,
} from "sakha/plugin-sdk/reply-payload";
export {
  GROUP_POLICY_BLOCKED_LABEL,
  resolveAllowlistProviderRuntimeGroupPolicy,
  resolveDefaultGroupPolicy,
  warnMissingProviderGroupPolicyFallbackOnce,
} from "sakha/plugin-sdk/runtime-group-policy";
export { isDangerousNameMatchingEnabled } from "sakha/plugin-sdk/dangerous-name-runtime";
export { logInboundDrop } from "sakha/plugin-sdk/channel-inbound";
