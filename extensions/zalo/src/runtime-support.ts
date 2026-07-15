// Zalo plugin module implements runtime support behavior.
export type { ReplyPayload } from "sakha/plugin-sdk/reply-runtime";
export type { SakhaConfig, GroupPolicy } from "sakha/plugin-sdk/config-contracts";
export type { MarkdownTableMode } from "sakha/plugin-sdk/config-contracts";
export type { BaseTokenResolution } from "sakha/plugin-sdk/channel-contract";
export type {
  BaseProbeResult,
  ChannelAccountSnapshot,
  ChannelMessageActionAdapter,
  ChannelMessageActionName,
  ChannelStatusIssue,
} from "sakha/plugin-sdk/channel-contract";
export type { SecretInput } from "sakha/plugin-sdk/secret-input";
export type { ChannelPlugin, PluginRuntime, WizardPrompter } from "sakha/plugin-sdk/core";
export type { RuntimeEnv } from "sakha/plugin-sdk/runtime";
export type { OutboundReplyPayload } from "sakha/plugin-sdk/reply-payload";
export {
  DEFAULT_ACCOUNT_ID,
  buildChannelConfigSchema,
  createDedupeCache,
  formatPairingApproveHint,
  jsonResult,
  normalizeAccountId,
  readStringParam,
  resolveClientIp,
} from "sakha/plugin-sdk/core";
export {
  applyAccountNameToChannelSection,
  applySetupAccountConfigPatch,
  buildSingleChannelSecretPromptState,
  mergeAllowFromEntries,
  migrateBaseNameToDefaultAccount,
  promptSingleChannelSecretInput,
  runSingleChannelSecretStep,
  setTopLevelChannelDmPolicyWithAllowFrom,
} from "sakha/plugin-sdk/setup";
export {
  buildSecretInputSchema,
  hasConfiguredSecretInput,
  normalizeResolvedSecretInputString,
  normalizeSecretInputString,
} from "sakha/plugin-sdk/secret-input";
export {
  buildTokenChannelStatusSummary,
  PAIRING_APPROVED_MESSAGE,
} from "sakha/plugin-sdk/channel-status";
export { buildBaseAccountStatusSnapshot } from "sakha/plugin-sdk/status-helpers";
export { chunkTextForOutbound } from "sakha/plugin-sdk/text-chunking";
export { formatAllowFromLowercase, isNormalizedSenderAllowed } from "sakha/plugin-sdk/allow-from";
export { addWildcardAllowFrom } from "sakha/plugin-sdk/setup";
export { resolveOpenProviderRuntimeGroupPolicy } from "sakha/plugin-sdk/runtime-group-policy";
export {
  warnMissingProviderGroupPolicyFallbackOnce,
  resolveDefaultGroupPolicy,
} from "sakha/plugin-sdk/runtime-group-policy";
export { createChannelPairingController } from "sakha/plugin-sdk/channel-pairing";
export { createChannelMessageReplyPipeline } from "sakha/plugin-sdk/channel-outbound";
export { logTypingFailure } from "sakha/plugin-sdk/channel-feedback";
export {
  deliverTextOrMediaReply,
  isNumericTargetId,
  sendPayloadWithChunkedTextAndMedia,
} from "sakha/plugin-sdk/reply-payload";
export { resolveInboundRouteEnvelopeBuilderWithRuntime } from "sakha/plugin-sdk/inbound-envelope";
export { waitForAbortSignal } from "sakha/plugin-sdk/runtime";
export {
  applyBasicWebhookRequestGuards,
  createFixedWindowRateLimiter,
  createWebhookAnomalyTracker,
  readJsonWebhookBodyOrReject,
  registerPluginHttpRoute,
  registerWebhookTarget,
  registerWebhookTargetWithPluginRoute,
  resolveWebhookPath,
  resolveWebhookTargetWithAuthOrRejectSync,
  WEBHOOK_ANOMALY_COUNTER_DEFAULTS,
  WEBHOOK_RATE_LIMIT_DEFAULTS,
  withResolvedWebhookRequestPipeline,
} from "sakha/plugin-sdk/webhook-ingress";
export type {
  RegisterWebhookPluginRouteOptions,
  RegisterWebhookTargetOptions,
} from "sakha/plugin-sdk/webhook-ingress";
