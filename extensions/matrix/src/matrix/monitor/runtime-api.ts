// Narrow Matrix monitor helper seam.
// Keep monitor internals off the broad package runtime-api barrel so monitor
// tests and shared workers do not pull unrelated Matrix helper surfaces.

export type { NormalizedLocation } from "sakha/plugin-sdk/channel-inbound";
export type { PluginRuntime, RuntimeLogger } from "sakha/plugin-sdk/plugin-runtime";
export type { BlockReplyContext, ReplyPayload } from "sakha/plugin-sdk/reply-runtime";
export type { MarkdownTableMode, SakhaConfig } from "sakha/plugin-sdk/config-contracts";
export type { RuntimeEnv } from "sakha/plugin-sdk/runtime";
export {
  addAllowlistUserEntriesFromConfigEntry,
  buildAllowlistResolutionSummary,
  canonicalizeAllowlistWithResolvedIds,
  formatAllowlistMatchMeta,
  patchAllowlistUsersInConfigEntries,
  summarizeMapping,
} from "sakha/plugin-sdk/allow-from";
export { createReplyPrefixOptions, createTypingCallbacks } from "sakha/plugin-sdk/channel-outbound";
export { formatLocationText, toLocationContext } from "sakha/plugin-sdk/channel-inbound";
export { getAgentScopedMediaLocalRoots } from "sakha/plugin-sdk/agent-media-payload";
export { logInboundDrop } from "sakha/plugin-sdk/channel-inbound";
export { logTypingFailure } from "sakha/plugin-sdk/channel-outbound";
export {
  buildChannelKeyCandidates,
  resolveChannelEntryMatch,
} from "sakha/plugin-sdk/channel-targets";
