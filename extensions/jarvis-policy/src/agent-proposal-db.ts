// Self-building agent proposals (jarvis-spec.md Phase 7, item 5: "Agent Factory pattern").
// The brain drafts a spec via the propose_agent tool; nothing is instantiated until the owner
// approves it through the CLI. Mirrors lockdown-db.ts/channel-trust-db.ts: durable SQLite state,
// append-style writes, no in-memory cache needed since this isn't a hot path.
import { getDb } from "./db.js";

export type AgentProposalStatus = "pending" | "approved" | "rejected";

export type AgentProposal = {
  id: number;
  proposedBy: string;
  name: string;
  purpose: string;
  systemPrompt: string;
  allowedTools: string[];
  model?: string;
  maxActionsPerHour?: number;
  maxDiskMb?: number;
  status: AgentProposalStatus;
  createdAt: string;
  decidedAt?: string;
};

let initialized = false;

function ensureSchema(): void {
  if (initialized) {
    return;
  }
  const opened = getDb();
  opened.exec(`
    CREATE TABLE IF NOT EXISTS agent_proposals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      proposed_by TEXT NOT NULL,
      name TEXT NOT NULL,
      purpose TEXT NOT NULL,
      system_prompt TEXT NOT NULL,
      allowed_tools_json TEXT NOT NULL,
      model TEXT,
      max_actions_per_hour INTEGER,
      max_disk_mb INTEGER,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL,
      decided_at TEXT
    );
  `);
  initialized = true;
}

function rowToProposal(row: {
  id: number;
  proposed_by: string;
  name: string;
  purpose: string;
  system_prompt: string;
  allowed_tools_json: string;
  model: string | null;
  max_actions_per_hour: number | null;
  max_disk_mb: number | null;
  status: string;
  created_at: string;
  decided_at: string | null;
}): AgentProposal {
  return {
    id: row.id,
    proposedBy: row.proposed_by,
    name: row.name,
    purpose: row.purpose,
    systemPrompt: row.system_prompt,
    allowedTools: JSON.parse(row.allowed_tools_json) as string[],
    model: row.model ?? undefined,
    maxActionsPerHour: row.max_actions_per_hour ?? undefined,
    maxDiskMb: row.max_disk_mb ?? undefined,
    status: row.status as AgentProposalStatus,
    createdAt: row.created_at,
    decidedAt: row.decided_at ?? undefined,
  };
}

export function createAgentProposal(input: {
  proposedBy: string;
  name: string;
  purpose: string;
  systemPrompt: string;
  allowedTools: string[];
  model?: string;
  maxActionsPerHour?: number;
  maxDiskMb?: number;
}): AgentProposal {
  ensureSchema();
  const createdAt = new Date().toISOString();
  const result = getDb()
    .prepare(
      `INSERT INTO agent_proposals
        (proposed_by, name, purpose, system_prompt, allowed_tools_json, model, max_actions_per_hour, max_disk_mb, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
    )
    .run(
      input.proposedBy,
      input.name,
      input.purpose,
      input.systemPrompt,
      JSON.stringify(input.allowedTools),
      input.model ?? null,
      input.maxActionsPerHour ?? null,
      input.maxDiskMb ?? null,
      createdAt,
    );
  return {
    id: Number(result.lastInsertRowid),
    proposedBy: input.proposedBy,
    name: input.name,
    purpose: input.purpose,
    systemPrompt: input.systemPrompt,
    allowedTools: input.allowedTools,
    model: input.model,
    maxActionsPerHour: input.maxActionsPerHour,
    maxDiskMb: input.maxDiskMb,
    status: "pending",
    createdAt,
  };
}

export function listAgentProposals(status?: AgentProposalStatus): AgentProposal[] {
  ensureSchema();
  const rows = status
    ? getDb().prepare("SELECT * FROM agent_proposals WHERE status = ? ORDER BY id DESC").all(status)
    : getDb().prepare("SELECT * FROM agent_proposals ORDER BY id DESC").all();
  return (rows as Parameters<typeof rowToProposal>[0][]).map(rowToProposal);
}

export function getAgentProposal(id: number): AgentProposal | undefined {
  ensureSchema();
  const row = getDb().prepare("SELECT * FROM agent_proposals WHERE id = ?").get(id) as
    | Parameters<typeof rowToProposal>[0]
    | undefined;
  return row ? rowToProposal(row) : undefined;
}

export function decideAgentProposal(
  id: number,
  status: "approved" | "rejected",
): AgentProposal | undefined {
  ensureSchema();
  const decidedAt = new Date().toISOString();
  getDb()
    .prepare(
      "UPDATE agent_proposals SET status = ?, decided_at = ? WHERE id = ? AND status = 'pending'",
    )
    .run(status, decidedAt, id);
  return getAgentProposal(id);
}
