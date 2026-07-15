// Control UI component: self-service review of jarvis-policy agent proposals (jarvis-spec.md
// Phase 9 follow-up). Mirrors staging-control.ts's placement/poll pattern. Approve needs three
// calls in sequence - the two core-owned steps (agents.create, config.patch) that any authorized
// operator client can call directly, plus the one narrow jarvis-policy RPC
// (agent-proposals.finalize-approval) for the two plugin-owned steps (write the Phase 2 manifest,
// flip the proposal to approved) that a browser client cannot do itself - jarvis-policy has no
// blessed seam to call agents.create/config.patch internally (plugin boundary), so this component
// orchestrates all three, mirroring exactly what the CLI's own `agent-proposals approve` command
// does server-side (extensions/jarvis-policy/src/cli.ts). Reject only needs the existing
// jarvis-policy.agent-proposals.decide RPC - no side effects to orchestrate.
import { LitElement, html, nothing } from "lit";
import { property, state } from "lit/decorators.js";
import type { GatewayBrowserClient } from "../gateway.js";

type AgentProposal = {
  id: number;
  proposedBy: string;
  name: string;
  purpose: string;
  systemPrompt: string;
  allowedTools: string[];
  model?: string;
  maxActionsPerHour?: number;
  maxDiskMb?: number;
  status: string;
};

const POLL_INTERVAL_MS = 15_000;

export class AgentProposalsControl extends LitElement {
  override createRenderRoot() {
    return this;
  }

  @property({ attribute: false }) client: GatewayBrowserClient | null | undefined;

  @state() private proposals: AgentProposal[] = [];
  @state() private open = false;
  @state() private busyId: number | null = null;
  @state() private error: string | null = null;

  private pollHandle: ReturnType<typeof setInterval> | undefined;

  override connectedCallback(): void {
    super.connectedCallback();
    void this.refresh();
    this.pollHandle = setInterval(() => void this.refresh(), POLL_INTERVAL_MS);
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    if (this.pollHandle) {
      clearInterval(this.pollHandle);
      this.pollHandle = undefined;
    }
  }

  private async refresh(): Promise<void> {
    if (!this.client) {
      return;
    }
    try {
      const result = await this.client.request<{ proposals: AgentProposal[] }>(
        "jarvis-policy.agent-proposals.list",
        { status: "pending" },
      );
      this.proposals = result.proposals ?? [];
    } catch {
      // Gateway not reachable yet; keep the last known state and try again on the next poll tick.
    }
  }

  private async reject(proposal: AgentProposal): Promise<void> {
    if (!this.client || this.busyId) {
      return;
    }
    this.busyId = proposal.id;
    this.error = null;
    try {
      await this.client.request("jarvis-policy.agent-proposals.decide", {
        id: proposal.id,
        status: "rejected",
      });
      await this.refresh();
    } catch (err) {
      this.error = err instanceof Error ? err.message : "Reject failed.";
    } finally {
      this.busyId = null;
    }
  }

  private async approve(proposal: AgentProposal): Promise<void> {
    if (!this.client || this.busyId) {
      return;
    }
    this.busyId = proposal.id;
    this.error = null;
    try {
      let agentId = proposal.name;
      try {
        const created = await this.client.request<{ agentId?: string }>("agents.create", {
          name: proposal.name,
          workspace: `~/.sakha/workspace-${proposal.name}`,
          model: proposal.model,
        });
        if (created.agentId) {
          agentId = created.agentId;
        }
      } catch (err) {
        // Retrying after a failed later step shouldn't abort here - same tolerance as the CLI.
        if (!(err instanceof Error && err.message.includes("already exists"))) {
          throw err;
        }
      }

      const currentConfig = await this.client.request<{ hash?: string }>("config.get", {});
      const patch = {
        agents: {
          list: [
            {
              id: agentId,
              tools: {
                allow: proposal.allowedTools,
                sandbox: { tools: { allow: proposal.allowedTools } },
              },
              sandbox: {
                mode: "all",
                scope: "agent",
                workspaceAccess: "none",
                docker: { network: "none" },
              },
            },
          ],
        },
      };
      await this.client.request("config.patch", {
        raw: JSON.stringify(patch),
        baseHash: currentConfig.hash,
        note: `Control UI: agent-proposals approve #${proposal.id}: sandbox + tool allowlist for self-built agent "${agentId}"`,
        // agents.create seeds a default tools.allow shape for the new entry; writing our own
        // allowlist here reads as a shrink to config.patch's array-merge safety check unless we
        // name the exact leaf paths being intentionally replaced (same fix as tools-control.ts).
        replacePaths: ["agents.list[].tools.allow", "agents.list[].tools.sandbox.tools.allow"],
      });

      await this.client.request("jarvis-policy.agent-proposals.finalize-approval", {
        id: proposal.id,
        agentId,
        live: false,
      });

      await this.refresh();
    } catch (err) {
      this.error = err instanceof Error ? err.message : "Approve failed.";
    } finally {
      this.busyId = null;
    }
  }

  private readonly toggleOpen = () => {
    this.open = !this.open;
    if (this.open) {
      void this.refresh();
    }
  };

  override render() {
    const count = this.proposals.length;
    return html`
      <div class="staging-control">
        <button
          type="button"
          class="staging-control__trigger"
          @click=${this.toggleOpen}
          title="Review pending agent proposals"
        >
          Proposals (${count})
        </button>
        ${this.open
          ? html`
              <div class="staging-control__panel agent-proposals-control__panel">
                ${count === 0
                  ? html`<div class="staging-control__row">No pending proposals.</div>`
                  : this.proposals.map(
                      (proposal) => html`
                        <div class="agent-proposals-control__item">
                          <div class="agent-proposals-control__name">
                            ${proposal.name} <span>#${proposal.id}</span>
                          </div>
                          <div class="agent-proposals-control__purpose">${proposal.purpose}</div>
                          <div class="agent-proposals-control__tools">
                            tools: ${proposal.allowedTools.join(", ") || "(none)"}
                          </div>
                          <div class="agent-proposals-control__actions">
                            <button
                              type="button"
                              ?disabled=${this.busyId === proposal.id}
                              @click=${() => void this.approve(proposal)}
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              ?disabled=${this.busyId === proposal.id}
                              @click=${() => void this.reject(proposal)}
                            >
                              Reject
                            </button>
                          </div>
                        </div>
                      `,
                    )}
                ${this.error
                  ? html`<div class="agent-proposals-control__error">${this.error}</div>`
                  : nothing}
              </div>
            `
          : nothing}
      </div>
    `;
  }
}

if (!customElements.get("agent-proposals-control")) {
  customElements.define("agent-proposals-control", AgentProposalsControl);
}
