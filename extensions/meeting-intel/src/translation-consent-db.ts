// Live meeting-translation cloud consent flag. Single-row durable state plus an in-memory cache,
// directly mirroring jarvis-policy/src/lockdown-db.ts's pattern. Owned by meeting-intel itself
// (not jarvis-policy) - this is a feature-level opt-in gate checked by meeting-intel's own
// session-start code, not a tool-call-level policy jarvis-policy's before_tool_call hook needs to
// intercept. Defaults off (opt-in), matching the draft-only-until-trusted precedent from
// jarvis-policy's channel-trust-db.ts. This is the ONE deliberately cloud-touching surface in
// meeting-intel: OpenAI is used only for the live/ephemeral transcribe+translate step while this
// flag is on; everything written to discussion_records is always summarized locally first.
import { getDb } from "./db.js";

let initialized = false;
let cachedEnabled = false;

function ensureSchema(): void {
  if (initialized) {
    return;
  }
  const opened = getDb();
  opened.exec(`
    CREATE TABLE IF NOT EXISTS translation_consent (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      enabled INTEGER NOT NULL
    );
  `);
  const row = opened.prepare("SELECT enabled FROM translation_consent WHERE id = 1").get() as
    | { enabled: number }
    | undefined;
  cachedEnabled = row ? row.enabled === 1 : false;
  initialized = true;
}

export function isMeetingTranslationEnabled(): boolean {
  ensureSchema();
  return cachedEnabled;
}

export function setMeetingTranslationEnabled(enabled: boolean): { enabled: boolean } {
  ensureSchema();
  getDb()
    .prepare(
      `INSERT INTO translation_consent (id, enabled) VALUES (1, ?)
       ON CONFLICT(id) DO UPDATE SET enabled = excluded.enabled`,
    )
    .run(enabled ? 1 : 0);
  cachedEnabled = enabled;
  return { enabled };
}
