/**
 * Active runtime config provider for the QQBot engine.
 *
 * Routing must re-evaluate `bindings[]` on every inbound message so that
 * peer/account binding edits made via the CLI take effect without
 * restarting the gateway. The provider hides the per-event lookup
 * behind a typed seam and falls back to the startup snapshot when the
 * runtime registry getter throws (e.g. snapshot not yet initialised).
 *
 * Issue #69546.
 */

import type { SakhaConfig } from "sakha/plugin-sdk/core";
import { getRuntimeConfig } from "sakha/plugin-sdk/runtime-config-snapshot";

export type GatewayCfgLoader = () => SakhaConfig;

export interface ActiveCfgProvider {
  getActiveCfg(): SakhaConfig;
}

export interface ActiveCfgProviderOptions {
  fallback: SakhaConfig;
  load?: GatewayCfgLoader;
}

export function createActiveCfgProvider(options: ActiveCfgProviderOptions): ActiveCfgProvider {
  const loader = options.load ?? defaultGatewayCfgLoader;
  const fallback = options.fallback;
  return {
    getActiveCfg(): SakhaConfig {
      return resolveActiveCfg(loader, fallback);
    },
  };
}

export function resolveActiveCfg(loader: GatewayCfgLoader, fallback: SakhaConfig): SakhaConfig {
  try {
    return loader();
  } catch {
    return fallback;
  }
}

function defaultGatewayCfgLoader(): SakhaConfig {
  return getRuntimeConfig();
}
