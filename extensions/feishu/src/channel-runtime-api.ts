// Feishu API module exposes the plugin public contract.
export type {
  ChannelMessageActionName,
  ChannelMeta,
  ChannelPlugin,
  ClawdbotConfig,
} from "../runtime-api.js";

export { DEFAULT_ACCOUNT_ID } from "sakha/plugin-sdk/account-resolution";
export { createActionGate } from "sakha/plugin-sdk/channel-actions";
export { buildChannelConfigSchema } from "sakha/plugin-sdk/channel-config-primitives";
export {
  buildProbeChannelStatusSummary,
  createDefaultChannelRuntimeState,
} from "sakha/plugin-sdk/status-helpers";
export { PAIRING_APPROVED_MESSAGE } from "sakha/plugin-sdk/channel-status";
export { chunkTextForOutbound } from "sakha/plugin-sdk/text-chunking";
