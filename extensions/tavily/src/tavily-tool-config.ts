// Tavily helper module supports tavily tool config behavior.
import type { SakhaConfig } from "sakha/plugin-sdk/config-contracts";
import type { SakhaPluginToolContext } from "sakha/plugin-sdk/plugin-entry";
import type { SakhaPluginApi } from "sakha/plugin-sdk/plugin-runtime";

export type TavilyToolConfigContext = Pick<
  SakhaPluginToolContext,
  "config" | "runtimeConfig" | "getRuntimeConfig"
>;

export function resolveTavilyToolConfig(
  api: SakhaPluginApi,
  ctx?: TavilyToolConfigContext,
): SakhaConfig {
  return ctx?.getRuntimeConfig?.() ?? ctx?.runtimeConfig ?? ctx?.config ?? api.config;
}
