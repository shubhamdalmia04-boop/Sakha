// Qa Channel API module exposes the plugin public contract.
export type {
  ChannelMessageActionAdapter,
  ChannelMessageActionName,
  ChannelGatewayContext,
} from "sakha/plugin-sdk/channel-contract";
export type { ChannelPlugin } from "sakha/plugin-sdk/channel-core";
export type { SakhaConfig } from "sakha/plugin-sdk/config-contracts";
export type { RuntimeEnv } from "sakha/plugin-sdk/runtime";
export type { PluginRuntime } from "sakha/plugin-sdk/runtime-store";
export {
  buildChannelConfigSchema,
  buildChannelOutboundSessionRoute,
  createChatChannelPlugin,
  defineChannelPluginEntry,
} from "sakha/plugin-sdk/channel-core";
export { jsonResult, readStringParam } from "sakha/plugin-sdk/channel-actions";
export { getChatChannelMeta } from "sakha/plugin-sdk/channel-plugin-common";
export {
  createComputedAccountStatusAdapter,
  createDefaultChannelRuntimeState,
} from "sakha/plugin-sdk/status-helpers";
export { createPluginRuntimeStore } from "sakha/plugin-sdk/runtime-store";
export { createChannelMessageReplyPipeline } from "sakha/plugin-sdk/channel-outbound";
