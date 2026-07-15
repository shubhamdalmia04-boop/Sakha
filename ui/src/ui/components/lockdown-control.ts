// Control UI component: master lockdown button (jarvis-spec.md Phase 5). Reachable from
// anywhere in the app shell (mounted in the topbar) since lockdown must be triggerable no
// matter which screen the operator is on.
import { LitElement, html, nothing } from "lit";
import { property, state } from "lit/decorators.js";
import type { GatewayBrowserClient } from "../gateway.js";

type LockdownState = {
  enabled: boolean;
  engagedAt: string | null;
  engagedBy: string | null;
  reason: string | null;
};

const POLL_INTERVAL_MS = 15_000;

export class LockdownControl extends LitElement {
  override createRenderRoot() {
    return this;
  }

  @property({ attribute: false }) client: GatewayBrowserClient | null | undefined;

  @state() private lockdownState: LockdownState | null = null;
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
      this.lockdownState = await this.client.request<LockdownState>(
        "jarvis-policy.lockdown.get",
        {},
      );
    } catch {
      // Gateway not reachable yet; keep the last known state and try again on the next poll tick.
    }
  }

  private async abortAllActiveSessions(): Promise<void> {
    if (!this.client) {
      return;
    }
    const result = await this.client.request<{
      sessions?: Array<{ key?: string; hasActiveRun?: boolean }>;
    }>("sessions.list", {});
    const active = (result.sessions ?? []).filter((session) => session.hasActiveRun && session.key);
    await Promise.all(
      active.map((session) =>
        this.client!.request("sessions.abort", { key: session.key }).catch(() => {
          // Best-effort: one stuck session must not block halting the rest.
        }),
      ),
    );
  }

  private async engage(): Promise<void> {
    if (!this.client || this.busy) {
      return;
    }
    const reason = window.prompt("Engage master lockdown. Optional reason:", "") ?? undefined;
    if (
      !window.confirm(
        "This blocks every future tool call and halts all active agent runs. Continue?",
      )
    ) {
      return;
    }
    this.busy = true;
    try {
      this.lockdownState = await this.client.request<LockdownState>("jarvis-policy.lockdown.set", {
        enabled: true,
        reason,
      });
      await this.abortAllActiveSessions();
    } finally {
      this.busy = false;
    }
  }

  private async release(): Promise<void> {
    if (!this.client || this.busy) {
      return;
    }
    if (!window.confirm("Release master lockdown and resume normal operation?")) {
      return;
    }
    this.busy = true;
    try {
      this.lockdownState = await this.client.request<LockdownState>("jarvis-policy.lockdown.set", {
        enabled: false,
      });
    } finally {
      this.busy = false;
    }
  }

  private readonly handleClick = () => {
    if (this.lockdownState?.enabled) {
      void this.release();
      return;
    }
    void this.engage();
  };

  override render() {
    if (!this.lockdownState) {
      return nothing;
    }
    const engaged = this.lockdownState.enabled;
    return html`
      <button
        type="button"
        class="lockdown-control ${engaged ? "lockdown-control--engaged" : ""}"
        ?disabled=${this.busy}
        @click=${this.handleClick}
        title=${engaged
          ? `Lockdown engaged${this.lockdownState.reason ? `: ${this.lockdownState.reason}` : ""}. Click to release.`
          : "Engage master lockdown"}
      >
        ${engaged ? "LOCKDOWN" : "Lockdown"}
      </button>
    `;
  }
}

if (!customElements.get("lockdown-control")) {
  customElements.define("lockdown-control", LockdownControl);
}
