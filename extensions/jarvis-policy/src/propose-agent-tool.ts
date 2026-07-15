// The `propose_agent` tool (jarvis-spec.md Phase 7, "Agent Factory pattern"): the brain drafts
// a new sub-agent spec here. This only records a pending proposal - it never creates, enables,
// or sandboxes anything by itself. Instantiation happens only through explicit owner approval
// via `sakha jarvis-policy agent-proposals approve <id>` (src/cli.ts), which is the one path
// that actually writes agents.list, a jarvis-policy manifest, and sandbox config.
import { Type } from "typebox";
import { createAgentProposal } from "./agent-proposal-db.js";

const ProposeAgentSchema = Type.Object(
  {
    name: Type.String({
      description: "Short agent id/name, e.g. 'grocery-list-agent'. Lowercase, hyphenated.",
    }),
    purpose: Type.String({ description: "One or two sentences: what this agent is for." }),
    systemPrompt: Type.String({ description: "The proposed agent's system prompt." }),
    allowedTools: Type.Array(Type.String(), {
      description: "Exact tool names this agent would be allowed to call. Keep this minimal.",
    }),
    model: Type.Optional(Type.String({ description: "Model override, e.g. ollama/qwen2.5:3b." })),
    maxActionsPerHour: Type.Optional(Type.Integer({ minimum: 1 })),
    maxDiskMb: Type.Optional(Type.Integer({ minimum: 1 })),
  },
  { additionalProperties: false },
);

export function createProposeAgentTool() {
  return {
    name: "propose_agent",
    label: "Propose New Agent",
    description:
      "Draft a spec for a brand-new sub-agent. This does NOT create the agent - it only queues a proposal for the owner to review and approve or reject. Use this instead of assuming a new agent can be spun up directly.",
    parameters: ProposeAgentSchema,
    async execute(_toolCallId: string, params: unknown) {
      const p = params as {
        name: string;
        purpose: string;
        systemPrompt: string;
        allowedTools: string[];
        model?: string;
        maxActionsPerHour?: number;
        maxDiskMb?: number;
      };
      const proposal = createAgentProposal({
        // Not security-critical (the queue is inert until an owner approves via CLI), so a
        // fixed label is fine here rather than threading the caller's agentId through
        // execute()'s (toolCallId, params, signal, onUpdate) signature, which doesn't carry it.
        proposedBy: "brain",
        name: p.name,
        purpose: p.purpose,
        systemPrompt: p.systemPrompt,
        allowedTools: p.allowedTools,
        model: p.model,
        maxActionsPerHour: p.maxActionsPerHour,
        maxDiskMb: p.maxDiskMb,
      });
      const text = `Proposal #${proposal.id} for agent "${proposal.name}" recorded. Nothing has been created yet - the owner must review and approve it (\`sakha jarvis-policy agent-proposals approve ${proposal.id}\`) before it can run.`;
      return { content: [{ type: "text" as const, text }], details: proposal };
    },
  };
}
