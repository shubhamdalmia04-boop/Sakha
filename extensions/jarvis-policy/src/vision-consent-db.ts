// Vision (camera/photo "what is this?") cloud consent flag. Single-row durable state plus an
// in-memory cache, directly mirroring lockdown-db.ts's pattern. Off by default (opt-in), matching
// the draft-only-until-trusted precedent from channel-trust-db.ts. This gates whether
// agents.defaults.imageModel points at a cloud (OpenAI) vision model or the local Ollama one -
// the ONE deliberately cloud-touching surface for camera Q&A. Nothing else about image handling
// (storage, main's own reasoning) changes based on this flag.
import { getDb } from "./db.js";

let initialized = false;
let cachedEnabled = false;

function ensureSchema(): void {
  if (initialized) {
    return;
  }
  const opened = getDb();
  opened.exec(`
    CREATE TABLE IF NOT EXISTS vision_consent (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      enabled INTEGER NOT NULL
    );
  `);
  const row = opened.prepare("SELECT enabled FROM vision_consent WHERE id = 1").get() as
    | { enabled: number }
    | undefined;
  cachedEnabled = row ? row.enabled === 1 : false;
  initialized = true;
}

export function isVisionCloudEnabled(): boolean {
  ensureSchema();
  return cachedEnabled;
}

export function setVisionCloudEnabled(enabled: boolean): { enabled: boolean } {
  ensureSchema();
  getDb()
    .prepare(
      `INSERT INTO vision_consent (id, enabled) VALUES (1, ?)
       ON CONFLICT(id) DO UPDATE SET enabled = excluded.enabled`,
    )
    .run(enabled ? 1 : 0);
  cachedEnabled = enabled;
  return { enabled };
}
