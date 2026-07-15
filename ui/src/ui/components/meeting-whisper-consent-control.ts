// Control UI component: self-service enable/disable for the live-audio OpenAI exception shared
// by meeting-intel's translation ("Record Meeting") and real-time whisper ("Sakha, start
// listening") features - both gate on the same isMeetingTranslationEnabled() flag, since both
// send live audio to OpenAI for transcription only (never storage). Off by default. Simpler than
// vision-consent-control.ts: this flag has no matching config field to patch, just the one
// gateway RPC pair the CLI's own `translation-consent set` command already uses.
import { LitElement, html } from "lit";
import { property, state } from "lit/decorators.js";
import type { GatewayBrowserClient } from "../gateway.js";

const POLL_INTERVAL_MS = 15_000;

export class MeetingWhisperConsentControl extends LitElement {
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
        "meeting-intel.translation-consent.get",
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
      await this.client.request("meeting-intel.translation-consent.set", { enabled });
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
        title="Send live meeting/whisper audio to OpenAI for transcription only (never storage) - needed for 'Record Meeting' and 'Sakha, start listening'. Off by default."
      >
        Meeting Whisper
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

if (!customElements.get("meeting-whisper-consent-control")) {
  customElements.define("meeting-whisper-consent-control", MeetingWhisperConsentControl);
}
