// Per-agent disk usage cap (jarvis-spec.md Phase 2 resource limits).
import fs from "node:fs";
import path from "node:path";
import { resolveStateDir } from "sakha/plugin-sdk/state-paths";

const CACHE_TTL_MS = 60_000;
const usageCache = new Map<string, { computedAt: number; bytes: number }>();

function directorySizeBytes(dir: string): number {
  let total = 0;
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return 0;
  }
  for (const entry of entries) {
    const entryPath = path.join(dir, entry.name);
    if (entry.isSymbolicLink()) {
      continue;
    }
    if (entry.isDirectory()) {
      total += directorySizeBytes(entryPath);
      continue;
    }
    try {
      total += fs.statSync(entryPath).size;
    } catch {
      // File disappeared mid-scan; skip it.
    }
  }
  return total;
}

/** Returns this agent's directory size in MB, cached for CACHE_TTL_MS to keep hot-path cheap. */
export function agentDiskUsageMb(agentId: string): number {
  const cached = usageCache.get(agentId);
  const now = Date.now();
  if (cached && now - cached.computedAt < CACHE_TTL_MS) {
    return cached.bytes / (1024 * 1024);
  }
  const agentDir = path.join(resolveStateDir(), "agents", agentId);
  const bytes = directorySizeBytes(agentDir);
  usageCache.set(agentId, { computedAt: now, bytes });
  return bytes / (1024 * 1024);
}
