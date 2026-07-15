// Qqbot API module exposes the plugin public contract.
export type { ChannelPlugin, SakhaPluginApi, PluginRuntime } from "sakha/plugin-sdk/core";
export type { SakhaConfig } from "sakha/plugin-sdk/config-contracts";
export type {
  SakhaPluginService,
  SakhaPluginServiceContext,
  PluginLogger,
} from "sakha/plugin-sdk/core";
export type { ResolvedQQBotAccount, QQBotAccountConfig } from "./src/types.js";
export { getQQBotRuntime, setQQBotRuntime } from "./src/bridge/runtime.js";
