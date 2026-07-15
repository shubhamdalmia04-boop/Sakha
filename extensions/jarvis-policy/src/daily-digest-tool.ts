// The `daily_digest` tool (jarvis-spec.md Phase 8, "here's what I did today"): formats recent
// policy_decisions rows into an already-readable summary so the heartbeat's daily-digest task
// doesn't have to synthesize one from raw rows - the small local model on this hardware is more
// reliable relaying a pre-built summary than composing one from scratch.
import { Type } from "typebox";
import { listRecentDecisions, type PolicyDecisionRow } from "./audit-db.js";

const DailyDigestSchema = Type.Object(
  {
    hours: Type.Optional(
      Type.Integer({
        minimum: 1,
        maximum: 168,
        description: "Lookback window in hours. Default 24.",
      }),
    ),
  },
  { additionalProperties: false },
);

function summarize(rows: PolicyDecisionRow[], hours: number): string {
  if (rows.length === 0) {
    return `No logged activity in the last ${hours}h.`;
  }
  const allowed = rows.filter((r) => r.decision === "allow").length;
  const denied = rows.filter((r) => r.decision === "deny").length;

  const byAgent = new Map<string, number>();
  for (const row of rows) {
    byAgent.set(row.agentId, (byAgent.get(row.agentId) ?? 0) + 1);
  }
  const agentLines = [...byAgent.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([agentId, count]) => `  - ${agentId}: ${count}`)
    .join("\n");

  const denials = rows.filter((r) => r.decision === "deny");
  const denialLines = denials
    .slice(0, 10)
    .map((r) => `  - ${r.agentId}: ${r.toolName ?? r.eventType} blocked (${r.reason})`)
    .join("\n");

  const proposals = rows.filter((r) => r.eventType === "agent_proposal");
  const proposalLines = proposals
    .slice(0, 10)
    .map((r) => `  - ${r.reason}`)
    .join("\n");

  const lockdowns = rows.filter((r) => r.eventType === "lockdown");
  const lockdownLines = lockdowns
    .slice(0, 5)
    .map((r) => `  - ${r.reason}`)
    .join("\n");

  const parts = [
    `Last ${hours}h: ${rows.length} logged action(s), ${allowed} allowed, ${denied} denied.`,
    `By agent:\n${agentLines}`,
  ];
  if (denialLines) {
    parts.push(`Blocked (worth a look):\n${denialLines}`);
  }
  if (proposalLines) {
    parts.push(`Agent proposals:\n${proposalLines}`);
  }
  if (lockdownLines) {
    parts.push(`Lockdown events:\n${lockdownLines}`);
  }
  return parts.join("\n\n");
}

export function createDailyDigestTool() {
  return {
    name: "daily_digest",
    label: "Daily Digest",
    description:
      "Summarize recent policy-logged activity (tool calls, denials, agent proposals, lockdown events) across all agents. Use this to report what happened over a period, e.g. for a daily check-in.",
    parameters: DailyDigestSchema,
    async execute(_toolCallId: string, params: unknown) {
      const { hours = 24 } = (params ?? {}) as { hours?: number };
      const sinceIso = new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();
      const rows = listRecentDecisions({ sinceIso, limit: 1000 });
      const text = summarize(rows, hours);
      return {
        content: [{ type: "text" as const, text }],
        details: { hours, rowCount: rows.length },
      };
    },
  };
}
