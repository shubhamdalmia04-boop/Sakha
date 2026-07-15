// Append-only SQLite audit log of every policy decision (jarvis-spec.md Phase 2).
// Never UPDATE/DELETE rows; only INSERT and SELECT.
import { getDb } from "./db.js";

export type PolicyDecisionEventType =
  | "tool_call"
  | "subagent_spawn"
  | "lockdown"
  | "channel_trust"
  | "agent_proposal"
  | "content_scan";
export type PolicyDecisionOutcome = "allow" | "deny";

export type PolicyDecisionEntry = {
  agentId: string;
  sessionKey?: string;
  eventType: PolicyDecisionEventType;
  toolName?: string;
  targetAgentId?: string;
  decision: PolicyDecisionOutcome;
  reason: string;
};

export type PolicyDecisionRow = PolicyDecisionEntry & {
  id: number;
  ts: string;
};

let initialized = false;

function ensureSchema(): void {
  if (initialized) {
    return;
  }
  const opened = getDb();
  opened.exec(`
    CREATE TABLE IF NOT EXISTS policy_decisions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ts TEXT NOT NULL,
      agent_id TEXT NOT NULL,
      session_key TEXT,
      event_type TEXT NOT NULL,
      tool_name TEXT,
      target_agent_id TEXT,
      decision TEXT NOT NULL,
      reason TEXT NOT NULL
    );
  `);
  opened.exec(
    "CREATE INDEX IF NOT EXISTS idx_policy_decisions_agent_ts ON policy_decisions(agent_id, ts);",
  );
  initialized = true;
}

/** Appends one policy decision. Never mutates or deletes existing rows. */
export function recordDecision(entry: PolicyDecisionEntry): void {
  ensureSchema();
  getDb()
    .prepare(
      `INSERT INTO policy_decisions
        (ts, agent_id, session_key, event_type, tool_name, target_agent_id, decision, reason)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      new Date().toISOString(),
      entry.agentId,
      entry.sessionKey ?? null,
      entry.eventType,
      entry.toolName ?? null,
      entry.targetAgentId ?? null,
      entry.decision,
      entry.reason,
    );
}

/** Counts tool-call actions by this agent since the given ISO timestamp (for rate caps). */
export function countActionsSince(agentId: string, sinceIso: string): number {
  ensureSchema();
  const row = getDb()
    .prepare(
      `SELECT COUNT(*) as count FROM policy_decisions
       WHERE agent_id = ? AND event_type = 'tool_call' AND decision = 'allow' AND ts >= ?`,
    )
    .get(agentId, sinceIso) as { count: number } | undefined;
  return row?.count ?? 0;
}

/** Lists the most recent policy decisions, newest first, for the audit view. */
export function listRecentDecisions(opts?: {
  agentId?: string;
  limit?: number;
  sinceIso?: string;
}): PolicyDecisionRow[] {
  ensureSchema();
  const limit = Math.min(Math.max(opts?.limit ?? 100, 1), 1000);
  const conditions: string[] = [];
  const params: (string | number)[] = [];
  if (opts?.agentId) {
    conditions.push("agent_id = ?");
    params.push(opts.agentId);
  }
  if (opts?.sinceIso) {
    conditions.push("ts >= ?");
    params.push(opts.sinceIso);
  }
  const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  const rows = getDb()
    .prepare(
      `SELECT id, ts, agent_id, session_key, event_type, tool_name, target_agent_id, decision, reason
       FROM policy_decisions ${where} ORDER BY id DESC LIMIT ?`,
    )
    .all(...params, limit);
  return (
    rows as Array<{
      id: number;
      ts: string;
      agent_id: string;
      session_key: string | null;
      event_type: PolicyDecisionEventType;
      tool_name: string | null;
      target_agent_id: string | null;
      decision: PolicyDecisionOutcome;
      reason: string;
    }>
  ).map((row) => ({
    id: row.id,
    ts: row.ts,
    agentId: row.agent_id,
    sessionKey: row.session_key ?? undefined,
    eventType: row.event_type,
    toolName: row.tool_name ?? undefined,
    targetAgentId: row.target_agent_id ?? undefined,
    decision: row.decision,
    reason: row.reason,
  }));
}
