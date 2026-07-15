import type { SakhaConfig } from "../config/types.sakha.js";

export const POST_CORE_UPDATE_SOURCE_CONFIG_PATH_ENV = "SAKHA_UPDATE_POST_CORE_SOURCE_CONFIG_PATH";

export type PreUpdateConfigRestoreInput = {
  sourceConfig: SakhaConfig;
  authoredConfig: SakhaConfig;
};
