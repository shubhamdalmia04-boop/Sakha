// Irc API module exposes the plugin public contract.
export { createAccountStatusSink } from "sakha/plugin-sdk/channel-outbound";
export { DEFAULT_ACCOUNT_ID } from "sakha/plugin-sdk/account-id";
export type { ChannelPlugin } from "sakha/plugin-sdk/channel-core";
export { PAIRING_APPROVED_MESSAGE } from "sakha/plugin-sdk/channel-status";
export { buildBaseChannelStatusSummary } from "sakha/plugin-sdk/status-helpers";
export { chunkTextForOutbound } from "sakha/plugin-sdk/text-chunking";
