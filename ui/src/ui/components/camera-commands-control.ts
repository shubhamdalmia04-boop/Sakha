// Control UI component: self-service enable/disable for the "camera.snap"/"camera.clip" node
// commands. These are classified as high-risk by core's node-command-policy (src/gateway/
// node-command-policy.ts's CAMERA_DANGEROUS_COMMANDS) and blocked on every platform by default -
// a paired device's camera should never be triggerable without the owner explicitly opting in.
// Mirrors tools-control.ts's poll/toggle pattern, but patches the plain
// gateway.nodes.allowCommands config array instead of a per-agent tool allowlist.
import { LitElement, html } from "lit";
import { property, state } from "lit/decorators.js";
import type { GatewayBrowserClient } from "../gateway.js";

const CAMERA_CAPTURE_COMMANDS = ["camera.snap", "camera.clip"];
const POLL_INTERVAL_MS = 15_000;

export class CameraCommandsControl extends LitElement {
  override createRenderRoot() {
    return this;
  }

  @property({ attribute: false }) client: GatewayBrowserClient | null | undefined;

  @state() private enabled = false;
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
      const current = await this.client.request<{ parsed?: unknown }>("config.get", {});
      const allowCommands = this.readAllowCommands(current.parsed);
      this.enabled = CAMERA_CAPTURE_COMMANDS.every((cmd) => allowCommands.includes(cmd));
    } catch {
      // Gateway not reachable yet; keep the last known state and try again on the next poll tick.
    }
  }

  private readAllowCommands(parsed: unknown): string[] {
    const gateway = (parsed as { gateway?: { nodes?: { allowCommands?: unknown } } } | undefined)
      ?.gateway;
    const raw = gateway?.nodes?.allowCommands;
    return Array.isArray(raw) ? raw.filter((v): v is string => typeof v === "string") : [];
  }

  private async toggle(enabled: boolean): Promise<void> {
    if (!this.client || this.busy) {
      return;
    }
    this.busy = true;
    try {
      const current = await this.client.request<{ parsed?: unknown; hash?: string }>(
        "config.get",
        {},
      );
      const existing = this.readAllowCommands(current.parsed);
      const nextAllowCommands = enabled
        ? [...new Set([...existing, ...CAMERA_CAPTURE_COMMANDS])]
        : existing.filter((cmd) => !CAMERA_CAPTURE_COMMANDS.includes(cmd));

      const patch = {
        gateway: {
          nodes: {
            allowCommands: nextAllowCommands,
          },
        },
      };
      await this.client.request("config.patch", {
        raw: JSON.stringify(patch),
        baseHash: current.hash,
        note: `Control UI: ${enabled ? "enable" : "disable"} camera.snap/camera.clip node commands`,
        // Shrinking this array (disabling) reads as a destructive edit to config.patch's
        // merge-by-id safety check, which refuses to drop array entries unless the caller
        // names the exact leaf path(s) being intentionally replaced.
        replacePaths: ["gateway.nodes.allowCommands"],
      });
      await this.refresh();
    } finally {
      this.busy = false;
    }
  }

  override render() {
    return html`
      <label
        class="staging-control__trigger ${this.enabled ? "staging-control__trigger--active" : ""}"
        style="gap: 6px; cursor: pointer;"
        title="Let a paired phone/tablet's camera be triggered remotely (camera.snap/camera.clip). Off by default - a real capability grant, not a UI nicety."
      >
        Camera Capture
        <input
          type="checkbox"
          ?checked=${this.enabled}
          ?disabled=${this.busy}
          @change=${(e: Event) => void this.toggle((e.target as HTMLInputElement).checked)}
        />
      </label>
    `;
  }
}

if (!customElements.get("camera-commands-control")) {
  customElements.define("camera-commands-control", CameraCommandsControl);
}
