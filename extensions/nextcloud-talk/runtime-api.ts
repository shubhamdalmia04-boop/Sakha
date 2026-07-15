// Private runtime barrel for the bundled Nextcloud Talk extension.
// Keep this barrel thin and aligned with the local extension surface.

export type { AllowlistMatch } from "sakha/plugin-sdk/allow-from";
export type { ChannelGroupContext } from "sakha/plugin-sdk/channel-contract";
export { logInboundDrop } from "sakha/plugin-sdk/channel-inbound";
export { createChannelPairingController } from "sakha/plugin-sdk/channel-pairing";
export type {
  BlockStreamingCoalesceConfig,
  DmConfig,
  DmPolicy,
  GroupPolicy,
  GroupToolPolicyConfig,
  SakhaConfig,
} from "sakha/plugin-sdk/config-contracts";
export {
  GROUP_POLICY_BLOCKED_LABEL,
  resolveAllowlistProviderRuntimeGroupPolicy,
  resolveDefaultGroupPolicy,
  warnMissingProviderGroupPolicyFallbackOnce,
} from "sakha/plugin-sdk/runtime-group-policy";
export { createChannelMessageReplyPipeline } from "sakha/plugin-sdk/channel-outbound";
export type { OutboundReplyPayload } from "sakha/plugin-sdk/reply-payload";
export { deliverFormattedTextWithAttachments } from "sakha/plugin-sdk/reply-payload";
export type { PluginRuntime } from "sakha/plugin-sdk/runtime-store";
export type { RuntimeEnv } from "sakha/plugin-sdk/runtime";
export type { SecretInput } from "sakha/plugin-sdk/secret-input";
export { fetchWithSsrFGuard } from "sakha/plugin-sdk/ssrf-runtime";
export { setNextcloudTalkRuntime } from "./src/runtime.js";
