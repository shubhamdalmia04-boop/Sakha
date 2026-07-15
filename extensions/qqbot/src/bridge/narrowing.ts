// Qqbot plugin module implements narrowing behavior.
import type { SakhaConfig } from "sakha/plugin-sdk/config-contracts";
import type { PluginRuntime } from "sakha/plugin-sdk/core";
import type { GatewayAccount } from "../engine/types.js";
import type { ResolvedQQBotAccount } from "../types.js";

/**
 * Map resolved plugin account to the engine gateway account shape (single assertion on nested config).
 */
export function toGatewayAccount(account: ResolvedQQBotAccount): GatewayAccount {
  return {
    accountId: account.accountId,
    appId: account.appId,
    clientSecret: account.clientSecret,
    markdownSupport: account.markdownSupport,
    systemPrompt: account.systemPrompt,
    config: account.config as GatewayAccount["config"],
  };
}

/**
 * Persist Sakha config through the injected plugin runtime (typed entry point).
 */
export async function writeSakhaConfigThroughRuntime(
  runtime: PluginRuntime,
  cfg: SakhaConfig,
): Promise<void> {
  await runtime.config.replaceConfigFile({
    nextConfig: cfg,
    afterWrite: { mode: "auto" },
  });
}
