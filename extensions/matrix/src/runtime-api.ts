// Matrix API module exposes the plugin public contract.
export {
  DEFAULT_ACCOUNT_ID,
  normalizeAccountId,
  normalizeOptionalAccountId,
} from "sakha/plugin-sdk/account-id";
export {
  createActionGate,
  jsonResult,
  readNumberParam,
  readPositiveIntegerParam,
  readReactionParams,
  readStringArrayParam,
  readStringParam,
  ToolAuthorizationError,
} from "sakha/plugin-sdk/channel-actions";
export { buildChannelConfigSchema } from "sakha/plugin-sdk/channel-config-primitives";
export type { ChannelPlugin } from "sakha/plugin-sdk/channel-core";
export type {
  BaseProbeResult,
  ChannelDirectoryEntry,
  ChannelGroupContext,
  ChannelMessageActionAdapter,
  ChannelMessageActionContext,
  ChannelMessageActionName,
  ChannelMessageToolDiscovery,
  ChannelOutboundAdapter,
  ChannelResolveKind,
  ChannelResolveResult,
  ChannelToolSend,
} from "sakha/plugin-sdk/channel-contract";
export {
  formatLocationText,
  toLocationContext,
  type NormalizedLocation,
} from "sakha/plugin-sdk/channel-inbound";
export { logInboundDrop } from "sakha/plugin-sdk/channel-inbound";
export { logTypingFailure } from "sakha/plugin-sdk/channel-outbound";
export { resolveAckReaction } from "sakha/plugin-sdk/channel-feedback";
export type { ChannelSetupInput } from "sakha/plugin-sdk/setup";
export type {
  SakhaConfig,
  ContextVisibilityMode,
  DmPolicy,
  GroupPolicy,
} from "sakha/plugin-sdk/config-contracts";
export type { GroupToolPolicyConfig } from "sakha/plugin-sdk/config-contracts";
export type { WizardPrompter } from "sakha/plugin-sdk/setup";
export type { SecretInput } from "sakha/plugin-sdk/secret-input";
export {
  GROUP_POLICY_BLOCKED_LABEL,
  resolveAllowlistProviderRuntimeGroupPolicy,
  resolveDefaultGroupPolicy,
  warnMissingProviderGroupPolicyFallbackOnce,
} from "sakha/plugin-sdk/runtime-group-policy";
export {
  addWildcardAllowFrom,
  formatDocsLink,
  hasConfiguredSecretInput,
  mergeAllowFromEntries,
  moveSingleAccountChannelSectionToDefaultAccount,
  promptAccountId,
  promptChannelAccessConfig,
  splitSetupEntries,
} from "sakha/plugin-sdk/setup";
export type { RuntimeEnv } from "sakha/plugin-sdk/runtime";
export {
  assertHttpUrlTargetsPrivateNetwork,
  closeDispatcher,
  createPinnedDispatcher,
  isPrivateOrLoopbackHost,
  resolvePinnedHostnameWithPolicy,
  ssrfPolicyFromDangerouslyAllowPrivateNetwork,
  ssrfPolicyFromAllowPrivateNetwork,
  type LookupFn,
  type SsrFPolicy,
} from "sakha/plugin-sdk/ssrf-runtime";
export { dispatchReplyFromConfigWithSettledDispatcher } from "sakha/plugin-sdk/channel-inbound";
export {
  ensureConfiguredAcpBindingReady,
  resolveConfiguredAcpBindingRecord,
} from "sakha/plugin-sdk/acp-binding-runtime";
export {
  buildProbeChannelStatusSummary,
  collectStatusIssuesFromLastError,
  PAIRING_APPROVED_MESSAGE,
} from "sakha/plugin-sdk/channel-status";
export {
  getSessionBindingService,
  resolveThreadBindingIdleTimeoutMsForChannel,
  resolveThreadBindingMaxAgeMsForChannel,
} from "sakha/plugin-sdk/conversation-runtime";
export { resolveOutboundSendDep } from "sakha/plugin-sdk/channel-outbound";
export { resolveAgentIdFromSessionKey } from "sakha/plugin-sdk/routing";
export { chunkTextForOutbound } from "sakha/plugin-sdk/text-chunking";
export { createChannelMessageReplyPipeline } from "sakha/plugin-sdk/channel-outbound";
export { loadOutboundMediaFromUrl } from "sakha/plugin-sdk/outbound-media";
export { normalizePollInput, type PollInput } from "sakha/plugin-sdk/poll-runtime";
export { writeJsonFileAtomically } from "sakha/plugin-sdk/json-store";
export {
  buildChannelKeyCandidates,
  resolveChannelEntryMatch,
} from "sakha/plugin-sdk/channel-targets";
export { buildTimeoutAbortSignal } from "./matrix/sdk/timeout-abort-signal.js";
export { formatZonedTimestamp } from "sakha/plugin-sdk/time-runtime";
export type { PluginRuntime, RuntimeLogger } from "sakha/plugin-sdk/plugin-runtime";
export type { ReplyPayload } from "sakha/plugin-sdk/reply-runtime";
// resolveMatrixAccountStringValues already comes from the Matrix API barrel.
// Re-exporting auth-precedence here makes TS source loaders define the export twice.
