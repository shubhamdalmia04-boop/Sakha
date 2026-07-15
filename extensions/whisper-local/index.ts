// Local Whisper realtime transcription plugin entrypoint (jarvis-spec.md Phase 4).
import { definePluginEntry } from "sakha/plugin-sdk/plugin-entry";
import { buildWhisperLocalRealtimeTranscriptionProvider } from "./src/realtime-transcription-provider.js";

export default definePluginEntry({
  id: "whisper-local",
  name: "Local Whisper Realtime Transcription",
  description: "Local-only realtime speech-to-text via whisper.cpp. No cloud fallback.",
  register(api) {
    api.registerRealtimeTranscriptionProvider(buildWhisperLocalRealtimeTranscriptionProvider());
  },
});
