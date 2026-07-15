// Control UI component: per-agent staging promote/demote button (jarvis-spec.md Phase 9).
// Mirrors lockdown-control.ts's placement/polling pattern, but covers a list of agents rather
// than one global boolean - a self-built agent starts in staging (message sends forced to
// dry-run) until the owner explicitly promotes it here or via `sakha jarvis-policy staging
// set <agentId> off`.
import { LitElement, html, nothing } from "lit";
import { property, state } from "lit/decorators.js";
import type { GatewayBrowserClient } from "../gateway.js";

type StagingAgent = { agentId: string; staging: boolean };

const POLL_INTERVAL_MS = 15_000;

export class StagingControl extends LitElement {
  override createRenderRoot() {
    return this;
  }

  @property({ attribute: false }) client: GatewayBrowserClient | null | undefined;

  @state() private agents: StagingAgent[] = [];
  @state() private open = false;
  @state() private busyAgentId: string | null = null;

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
      const result = await this.client.request<{ agents: StagingAgent[] }>(
        "jarvis-policy.staging.list",
        {},
      );
      this.agents = result.agents ?? [];
    } catch {
      // Gateway not reachable yet; keep the last known state and try again on the next poll tick.
    }
  }

  private async toggle(agentId: string, nextStaging: boolean): Promise<void> {
    if (!this.client || this.busyAgentId) {
      return;
    }
    if (
      !nextStaging &&
      !window.confirm(
        `Promote "${agentId}" to live? Its message sends will stop being forced to dry-run.`,
      )
    ) {
      return;
    }
    this.busyAgentId = agentId;
    try {
      await this.client.request("jarvis-policy.staging.set", { agentId, staging: nextStaging });
      await this.refresh();
    } finally {
      this.busyAgentId = null;
    }
  }

  private readonly toggleOpen = () => {
    this.open = !this.open;
    if (this.open) {
      void this.refresh();
    }
  };

  override render() {
    const stagingCount = this.agents.filter((a) => a.staging).length;
    return html`
      <div class="staging-control">
        <button
          type="button"
          class="staging-control__trigger ${stagingCount > 0
            ? "staging-control__trigger--active"
            : ""}"
          @click=${this.toggleOpen}
          title="Manage staging mode per agent"
        >
          Staging${stagingCount > 0 ? ` (${stagingCount})` : ""}
        </button>
        ${this.open
          ? html`
              <div class="staging-control__panel">
                ${this.agents.length === 0
                  ? html`<div class="staging-control__empty">No agent manifests on file yet.</div>`
                  : this.agents.map(
                      (agent) => html`
                        <label class="staging-control__row">
                          <span class="staging-control__name">${agent.agentId}</span>
                          <input
                            type="checkbox"
                            ?checked=${!agent.staging}
                            ?disabled=${this.busyAgentId === agent.agentId}
                            @change=${(e: Event) =>
                              void this.toggle(
                                agent.agentId,
                                !(e.target as HTMLInputElement).checked,
                              )}
                          />
                          <span class="staging-control__state"
                            >${agent.staging ? "staging" : "live"}</span
                          >
                        </label>
                      `,
                    )}
              </div>
            `
          : nothing}
      </div>
    `;
  }
}

if (!customElements.get("staging-control")) {
  customElements.define("staging-control", StagingControl);
}
