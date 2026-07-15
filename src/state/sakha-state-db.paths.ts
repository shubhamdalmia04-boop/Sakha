// State database path helpers resolve shared Sakha state DB paths.
import os from "node:os";
import path from "node:path";
import { isMainThread, threadId } from "node:worker_threads";
import { resolveStateDir } from "../config/paths.js";
import { parseStrictNonNegativeInteger } from "../infra/parse-finite-number.js";

/**
 * Path helpers for the shared Sakha SQLite state database.
 *
 * Tests get worker-scoped temp state roots unless they explicitly provide
 * `SAKHA_STATE_DIR`, which prevents parallel Vitest workers from sharing WAL files.
 */
function resolveSakhaStateRootDir(env: NodeJS.ProcessEnv): string {
  if (env.SAKHA_STATE_DIR?.trim()) {
    return resolveStateDir(env);
  }
  if (env.VITEST || env.NODE_ENV === "test") {
    const workerId = parseStrictNonNegativeInteger(
      env.VITEST_WORKER_ID ?? env.VITEST_POOL_ID ?? "",
    );
    const shardSuffix =
      workerId !== undefined
        ? `${process.pid}-${workerId}`
        : isMainThread
          ? String(process.pid)
          : `${process.pid}-${threadId}`;
    return path.join(os.tmpdir(), "sakha-test-state", shardSuffix);
  }
  return resolveStateDir(env);
}

/** Resolve the directory that contains the shared state SQLite file. */
export function resolveSakhaStateSqliteDir(env: NodeJS.ProcessEnv = process.env): string {
  return path.join(resolveSakhaStateRootDir(env), "state");
}

/** Resolve the shared state SQLite file path. */
export function resolveSakhaStateSqlitePath(env: NodeJS.ProcessEnv = process.env): string {
  return path.join(resolveSakhaStateSqliteDir(env), "sakha.sqlite");
}
