// Control UI component: content-scan ingestion-halt badge. Structural clone of
// lockdown-control.ts, but narrower - this only reflects/clears the content-scan pipeline's own
// halt state (extensions/jarvis-policy/src/ingestion-halt-db.ts), never master lockdown. No
// "engage" action is exposed here: engagement only ever happens internally from a malicious-
// content verdict (extensions/jarvis-policy/src/content-scan.ts), never from the UI - only
// "Clear" (after the owner has manually reviewed the quarantined file) is a user action.
import { LitElement, html, nothing } from "lit";
import { property, state } from "lit/decorators.js";
import type { GatewayBrowserClient } from "../gateway.js";

type IngestionHaltState = {
  enabled: boolean;
  engagedAt: string | null;
  source: string | null;
  quarantinedFile: string | null;
  reason: string | null;
};

const POLL_INTERVAL_MS = 15_000;

export class IngestionHaltControl extends LitElement {
  override createRenderRoot() {
    return this;
  }

  @property({ attribute: false }) client: GatewayBrowserClient | null | undefined;

  @state() private haltState: IngestionHaltState | null = null;
  @state() private busy = false;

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
      this.haltState = await this.client.request<IngestionHaltState>(
        "jarvis-policy.ingestion-halt.get",
        {},
      );
    } catch {
      // Gateway not reachable yet; keep the last known state and try again on the next poll tick.
    }
  }

  private async clear(): Promise<void> {
    if (!this.client || this.busy) {
      return;
    }
    if (
      !window.confirm(
        `Clear the ingestion halt? Only do this after manually reviewing the quarantined file:\n${this.haltState?.quarantinedFile ?? "(unknown)"}`,
      )
    ) {
      return;
    }
    this.busy = true;
    try {
      this.haltState = await this.client.request<IngestionHaltState>(
        "jarvis-policy.ingestion-halt.clear",
        {},
      );
    } finally {
      this.busy = false;
    }
  }

  private readonly handleClick = () => {
    if (this.haltState?.enabled) {
      void this.clear();
    }
  };

  override render() {
    // No badge at all when nothing has ever engaged the halt - keeps the topbar quiet by default,
    // matching tools-control.ts/staging-control.ts/agent-proposals-control.ts's "only show up
    // when there's something to see or act on" convention (unlike lockdown-control.ts, which is
    // always visible since master lockdown is a deliberate, frequently-checked control).
    if (!this.haltState || !this.haltState.enabled) {
      return nothing;
    }
    return html`
      <button
        type="button"
        class="lockdown-control lockdown-control--engaged"
        ?disabled=${this.busy}
        @click=${this.handleClick}
        title="Ingestion halted: ${this.haltState.source ?? "unknown source"}, quarantined ${this
          .haltState.quarantinedFile ?? "(unknown)"} at ${this.haltState
          .engagedAt}. Click to clear after manual review."
      >
        INGESTION HALTED
      </button>
    `;
  }
}

if (!customElements.get("ingestion-halt-control")) {
  customElements.define("ingestion-halt-control", IngestionHaltControl);
}
