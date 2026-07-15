// Private runtime barrel for the bundled Google Chat extension.
// Keep this barrel thin and avoid broad plugin-sdk surfaces during bootstrap.

export { DEFAULT_ACCOUNT_ID } from "sakha/plugin-sdk/account-id";
export {
  createActionGate,
  jsonResult,
  readNumberParam,
  readReactionParams,
  readStringParam,
} from "sakha/plugin-sdk/channel-actions";
export { buildChannelConfigSchema } from "sakha/plugin-sdk/channel-config-primitives";
export type {
  ChannelMessageActionAdapter,
  ChannelMessageActionName,
  ChannelStatusIssue,
} from "sakha/plugin-sdk/channel-contract";
export { missingTargetError } from "sakha/plugin-sdk/channel-feedback";
export {
  createAccountStatusSink,
  runPassiveAccountLifecycle,
} from "sakha/plugin-sdk/channel-outbound";
export { createChannelPairingController } from "sakha/plugin-sdk/channel-pairing";
export { createChannelMessageReplyPipeline } from "sakha/plugin-sdk/channel-outbound";
export { PAIRING_APPROVED_MESSAGE } from "sakha/plugin-sdk/channel-status";
export { chunkTextForOutbound } from "sakha/plugin-sdk/text-chunking";
export type { SakhaConfig } from "sakha/plugin-sdk/config-contracts";
export { GoogleChatConfigSchema } from "sakha/plugin-sdk/bundled-channel-config-schema";
export {
  GROUP_POLICY_BLOCKED_LABEL,
  resolveAllowlistProviderRuntimeGroupPolicy,
  resolveDefaultGroupPolicy,
  warnMissingProviderGroupPolicyFallbackOnce,
} from "sakha/plugin-sdk/runtime-group-policy";
export { isDangerousNameMatchingEnabled } from "sakha/plugin-sdk/dangerous-name-runtime";
export { readRemoteMediaBuffer, resolveChannelMediaMaxBytes } from "sakha/plugin-sdk/media-runtime";
export { loadOutboundMediaFromUrl } from "sakha/plugin-sdk/outbound-media";
export type { PluginRuntime } from "sakha/plugin-sdk/runtime-store";
export { fetchWithSsrFGuard } from "sakha/plugin-sdk/ssrf-runtime";
export type { GoogleChatAccountConfig, GoogleChatConfig } from "sakha/plugin-sdk/config-contracts";
export { extractToolSend } from "sakha/plugin-sdk/tool-send";
export { resolveInboundMentionDecision } from "sakha/plugin-sdk/channel-inbound";
export { resolveInboundRouteEnvelopeBuilderWithRuntime } from "sakha/plugin-sdk/inbound-envelope";
export { resolveWebhookPath } from "sakha/plugin-sdk/webhook-ingress";
export {
  registerWebhookTargetWithPluginRoute,
  resolveWebhookTargetWithAuthOrReject,
  withResolvedWebhookRequestPipeline,
} from "sakha/plugin-sdk/webhook-targets";
export {
  createWebhookInFlightLimiter,
  readJsonWebhookBodyOrReject,
  type WebhookInFlightLimiter,
} from "sakha/plugin-sdk/webhook-request-guards";
export { setGoogleChatRuntime } from "./src/runtime.js";
