// Mattermost API module exposes the plugin public contract.
export { createAccountStatusSink } from "sakha/plugin-sdk/channel-outbound";
export type { ChannelPlugin } from "sakha/plugin-sdk/core";
export { DEFAULT_ACCOUNT_ID } from "sakha/plugin-sdk/core";
export { chunkTextForOutbound } from "sakha/plugin-sdk/text-chunking";
