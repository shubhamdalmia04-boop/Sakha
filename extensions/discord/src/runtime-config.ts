// Discord helper module supports runtime config behavior.
import {
  getRuntimeConfigSnapshot,
  getRuntimeConfigSourceSnapshot,
  selectApplicableRuntimeConfig,
} from "sakha/plugin-sdk/runtime-config-snapshot";
import type { SakhaConfig } from "./runtime-api.js";

export function selectDiscordRuntimeConfig(inputConfig: SakhaConfig): SakhaConfig {
  return (
    selectApplicableRuntimeConfig({
      inputConfig,
      runtimeConfig: getRuntimeConfigSnapshot(),
      runtimeSourceConfig: getRuntimeConfigSourceSnapshot(),
    }) ?? inputConfig
  );
}
