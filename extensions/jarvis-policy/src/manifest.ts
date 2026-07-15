// Agent Spec / permission manifest: the per-agent contract the policy engine checks
// every tool call and subagent-spawn request against (jarvis-spec.md Phase 2).
import fs from "node:fs";
import path from "node:path";
import { resolveStateDir } from "sakha/plugin-sdk/state-paths";

export type AgentSpecManifest = {
  id: string;
  name: string;
  systemPrompt?: string;
  model?: string;
  /** Tool names this agent may invoke. Anything else is denied. */
  allowedTools: string[];
  /** Agent ids this agent is pre-approved to spawn as subagents. Empty means none. */
  allowedSpawnTargets?: string[];
  /**
   * Documented network scope for this agent (e.g. ["localhost"]). Enforced by the
   * Phase 0/1 firewall + Ollama-only brain, not independently re-checked here; kept
   * on the manifest so the manifest is the single readable source of an agent's
   * declared capabilities.
   */
  networkScope?: string[];
  resourceLimits?: {
    maxActionsPerHour?: number;
    maxDiskMb?: number;
  };
  /**
   * Staging mode (jarvis-spec.md Phase 8, "test/staging mode for new agents/skills"): while
   * true, any outbound-send-shaped message tool call from this agent is forced to `dryRun:
   * true` regardless of what the agent itself requested, so a newly built agent can be
   * exercised for real without ever actually reaching a channel. Promote out of staging
   * (`sakha jarvis-policy staging set <agentId> off`) once it has proven itself.
   */
  staging?: boolean;
};

function manifestsDir(): string {
  return path.join(resolveStateDir(), "jarvis", "manifests");
}

const manifestCache = new Map<string, { mtimeMs: number; manifest: AgentSpecManifest }>();

/** Loads the Agent Spec manifest for an agent id, or undefined if none exists. */
export function loadManifest(agentId: string): AgentSpecManifest | undefined {
  const filePath = path.join(manifestsDir(), `${agentId}.json`);
  let stat: fs.Stats;
  try {
    stat = fs.statSync(filePath);
  } catch {
    return undefined;
  }
  const cached = manifestCache.get(agentId);
  if (cached && cached.mtimeMs === stat.mtimeMs) {
    return cached.manifest;
  }
  const raw = fs.readFileSync(filePath, "utf8");
  const manifest = JSON.parse(raw) as AgentSpecManifest;
  manifestCache.set(agentId, { mtimeMs: stat.mtimeMs, manifest });
  return manifest;
}

/** Writes/overwrites an Agent Spec manifest. Used by setup tooling, not the hot path. */
export function writeManifest(manifest: AgentSpecManifest): void {
  const dir = manifestsDir();
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const filePath = path.join(dir, `${manifest.id}.json`);
  fs.writeFileSync(filePath, `${JSON.stringify(manifest, null, 2)}\n`, { mode: 0o600 });
  manifestCache.delete(manifest.id);
}

/** Lists every agent id that currently has a manifest on file. */
export function listManifestAgentIds(): string[] {
  let entries: string[];
  try {
    entries = fs.readdirSync(manifestsDir());
  } catch {
    return [];
  }
  return entries
    .filter((name) => name.endsWith(".json"))
    .map((name) => name.replace(/\.json$/, ""));
}
