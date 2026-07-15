// Private runtime barrel for the bundled Feishu extension.
// Keep this barrel thin and generic-only.

export type {
  AllowlistMatch,
  AnyAgentTool,
  BaseProbeResult,
  ChannelGroupContext,
  ChannelMessageActionName,
  ChannelMeta,
  ChannelOutboundAdapter,
  ChannelPlugin,
  HistoryEntry,
  SakhaConfig,
  SakhaPluginApi,
  OutboundIdentity,
  PluginRuntime,
  ReplyPayload,
} from "sakha/plugin-sdk/core";
export type { SakhaConfig as ClawdbotConfig } from "sakha/plugin-sdk/core";
export type RuntimeEnv = {
  log: (...args: unknown[]) => void;
  error: (...args: unknown[]) => void;
  exit: (code: number) => void;
};
export type { GroupToolPolicyConfig } from "sakha/plugin-sdk/config-contracts";
export {
  DEFAULT_ACCOUNT_ID,
  buildChannelConfigSchema,
  createActionGate,
  createDedupeCache,
} from "sakha/plugin-sdk/core";
export {
  PAIRING_APPROVED_MESSAGE,
  buildProbeChannelStatusSummary,
  createDefaultChannelRuntimeState,
} from "sakha/plugin-sdk/channel-status";
export { buildAgentMediaPayload } from "sakha/plugin-sdk/agent-media-payload";
export { createChannelPairingController } from "sakha/plugin-sdk/channel-pairing";
export { createReplyPrefixContext } from "sakha/plugin-sdk/channel-outbound";
export {
  evaluateSupplementalContextVisibility,
  filterSupplementalContextItems,
  resolveChannelContextVisibilityMode,
} from "sakha/plugin-sdk/context-visibility-runtime";
export { getSessionEntry } from "sakha/plugin-sdk/session-store-runtime";
export { readJsonFileWithFallback } from "sakha/plugin-sdk/json-store";
export { normalizeAgentId } from "sakha/plugin-sdk/routing";
export { chunkTextForOutbound } from "sakha/plugin-sdk/text-chunking";
export {
  isRequestBodyLimitError,
  readRequestBodyWithLimit,
  requestBodyErrorToText,
} from "sakha/plugin-sdk/webhook-ingress";
export { setFeishuRuntime } from "./src/runtime.js";
