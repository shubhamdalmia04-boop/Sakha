// Control UI component: self-service per-tool enable/disable for the main agent (jarvis-spec.md
// Phase 9). Mirrors staging-control.ts's placement/poll pattern. Unlike staging (a pure
// jarvis-policy concern), toggling a tool must update two systems in lockstep: core's
// `agents.list[].tools.allow`/`sandbox.tools.allow` (via the public `config.patch` RPC, the same
// one the CLI's agent-proposals approve flow already uses) and jarvis-policy's own manifest
// (`jarvis-policy.tools.set`) - jarvis-policy has no blessed seam to call config.patch internally
// itself (plugin boundary), so this component orchestrates both calls per toggle.
import { LitElement, html, nothing } from "lit";
import { property, state } from "lit/decorators.js";
import type { GatewayBrowserClient } from "../gateway.js";

type ToolEntry = { name: string; label: string; enabled: boolean };

const AGENT_ID = "main";
const POLL_INTERVAL_MS = 15_000;

export class ToolsControl extends LitElement {
  override createRenderRoot() {
    return this;
  }

  @property({ attribute: false }) client: GatewayBrowserClient | null | undefined;

  @state() private tools: ToolEntry[] = [];
  @state() private open = false;
  @state() private busyTool: string | null = null;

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
      const result = await this.client.request<{ tools: ToolEntry[] }>("jarvis-policy.tools.list", {
        agentId: AGENT_ID,
      });
      this.tools = result.tools ?? [];
    } catch {
      // Gateway not reachable yet; keep the last known state and try again on the next poll tick.
    }
  }

  private async toggle(tool: string, enabled: boolean): Promise<void> {
    if (!this.client || this.busyTool) {
      return;
    }
    this.busyTool = tool;
    try {
      const nextAllowed = this.tools
        .map((t) => (t.name === tool ? { ...t, enabled } : t))
        .filter((t) => t.enabled)
        .map((t) => t.name);

      const currentConfig = await this.client.request<{ hash?: string }>("config.get", {});
      const patch = {
        agents: {
          list: [
            {
              id: AGENT_ID,
              tools: {
                allow: nextAllowed,
                sandbox: { tools: { allow: nextAllowed } },
              },
            },
          ],
        },
      };
      await this.client.request("config.patch", {
        raw: JSON.stringify(patch),
        baseHash: currentConfig.hash,
        note: `Control UI: ${enabled ? "enable" : "disable"} tool "${tool}" for agent "${AGENT_ID}"`,
        // Shrinking these arrays reads as a destructive edit to config.patch's merge-by-id
        // safety check, which refuses to drop array entries unless the caller names the
        // exact leaf path(s) being intentionally replaced.
        replacePaths: ["agents.list[].tools.allow", "agents.list[].tools.sandbox.tools.allow"],
      });
      await this.client.request("jarvis-policy.tools.set", { agentId: AGENT_ID, tool, enabled });
      await this.refresh();
    } finally {
      this.busyTool = null;
    }
  }

  private readonly toggleOpen = () => {
    this.open = !this.open;
    if (this.open) {
      void this.refresh();
    }
  };

  override render() {
    const enabledCount = this.tools.filter((t) => t.enabled).length;
    return html`
      <div class="staging-control">
        <button
          type="button"
          class="staging-control__trigger"
          @click=${this.toggleOpen}
          title="Enable or disable Sakha's tools"
        >
          Tools (${enabledCount}/${this.tools.length})
        </button>
        ${this.open
          ? html`
              <div class="staging-control__panel">
                ${this.tools.map(
                  (tool) => html`
                    <label class="staging-control__row">
                      <span class="staging-control__name">${tool.label}</span>
                      <input
                        type="checkbox"
                        ?checked=${tool.enabled}
                        ?disabled=${this.busyTool === tool.name}
                        @change=${(e: Event) =>
                          void this.toggle(tool.name, (e.target as HTMLInputElement).checked)}
                      />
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

if (!customElements.get("tools-control")) {
  customElements.define("tools-control", ToolsControl);
}
