// Fixed AI-disclosure line for every outbound/inbound call (jarvis-spec.md Phase 6,
// principle #9: "no silent impersonation"). This exact string must also be set as
// `plugins.entries.voice-call.config.inboundGreeting` in sakha.json so inbound calls
// open with it too - the voice-call plugin has no way to read a value from another
// plugin's module at config-parse time, so the two copies are kept in sync by convention.
export const CALL_DISCLOSURE_LINE =
  "Hi, this is Sakha, an AI assistant. I can take a message on the owner's behalf.";

/** True if a message opens with the fixed disclosure line (case/whitespace-insensitive prefix check). */
export function messageStartsWithDisclosure(message: string): boolean {
  return message.trim().toLowerCase().startsWith(CALL_DISCLOSURE_LINE.toLowerCase());
}
