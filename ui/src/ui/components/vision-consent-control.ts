// Control UI component: self-service enable/disable for the OpenAI cloud exception used by
// camera/photo "what is this" answers (jarvis-policy's vision-consent flag). Off by default -
// flipping it on repoints agents.defaults.imageModel at OpenAI (fast, accurate) instead of the
// local Ollama vision model. Mirrors camera-commands-control.ts's poll/toggle shape, but also
// records jarvis-policy's own consent flag alongside the config.patch, since jarvis-policy has no
// blessed seam to call config.patch internally itself (plugin boundary) - same two-step
// orchestration the CLI's own `vision-consent set` command performs.
import { LitElement, html } from "lit";
import { property, state } from "lit/decorators.js";
import type { GatewayBrowserClient } from "../gateway.js";

const CLOUD_IMAGE_MODEL = "openai/gpt-5.5";
const LOCAL_IMAGE_MODEL = "ollama/llava:7b";
const POLL_INTERVAL_MS = 15_000;

export class VisionConsentControl extends LitElement {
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
      const result = await this.client.request<{ enabled?: boolean }>(
        "jarvis-policy.vision-consent.get",
        {},
      );
      this.enabled = result.enabled === true;
    } catch {
      // Gateway not reachable yet; keep the last known state and try again on the next poll tick.
    }
  }

  private async toggle(enabled: boolean): Promise<void> {
    if (!this.client || this.busy) {
      return;
    }
    this.busy = true;
    try {
      const current = await this.client.request<{ hash?: string }>("config.get", {});
      const imageModel = enabled ? CLOUD_IMAGE_MODEL : LOCAL_IMAGE_MODEL;
      await this.client.request("config.patch", {
        raw: JSON.stringify({ agents: { defaults: { imageModel } } }),
        baseHash: current.hash,
        note: `Control UI: ${enabled ? "enable" : "disable"} vision cloud - agents.defaults.imageModel -> ${imageModel}`,
      });
      await this.client.request("jarvis-policy.vision-consent.set", { enabled });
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
        title="Use OpenAI for camera/photo 'what is this' answers instead of local Ollama - faster and more accurate, but sends the photo to OpenAI while on. Off by default."
      >
        Vision Cloud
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

if (!customElements.get("vision-consent-control")) {
  customElements.define("vision-consent-control", VisionConsentControl);
}
