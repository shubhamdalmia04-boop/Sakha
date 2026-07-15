// Voice Call plugin module implements core bridge behavior.
import type { SakhaPluginApi } from "../api.js";
import type { VoiceCallCoreSessionConfig, VoiceCallTtsConfig } from "./config.js";

// Narrow core runtime/config contracts consumed by the voice-call plugin.

/** Core config subset read by voice-call helpers. */
export type CoreConfig = {
  session?: VoiceCallCoreSessionConfig & { store?: string };
  messages?: {
    tts?: VoiceCallTtsConfig;
  };
  [key: string]: unknown;
};

/** Agent runtime API subset exposed through the plugin SDK. */
export type CoreAgentDeps = SakhaPluginApi["runtime"]["agent"];
