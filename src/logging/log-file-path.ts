// Log file path helpers resolve log output paths for local runtime logs.
import path from "node:path";
import type { SakhaConfig } from "../config/types.js";
import { POSIX_SAKHA_TMP_DIR, resolvePreferredSakhaTmpDir } from "../infra/tmp-sakha-dir.js";
import { canUseNodeFs, formatLocalDate, LOG_PREFIX, LOG_SUFFIX } from "./log-file-shared.js";

function resolveDefaultRollingLogFile(date = new Date()): string {
  const logDir = canUseNodeFs() ? resolvePreferredSakhaTmpDir() : POSIX_SAKHA_TMP_DIR;
  return path.join(logDir, `${LOG_PREFIX}-${formatLocalDate(date)}${LOG_SUFFIX}`);
}

/** Resolves the configured log file or today's rolling default log path. */
export function resolveConfiguredLogFilePath(config?: SakhaConfig | null): string {
  return config?.logging?.file ?? resolveDefaultRollingLogFile();
}
