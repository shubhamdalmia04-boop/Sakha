// Per-channel outbound trust flags (jarvis-spec.md Phase 7, principle #12: "Default new
// outbound integrations to draft-only until the owner has explicitly enabled auto-send for
// that specific channel"). Mirrors lockdown-db.ts's pattern: durable SQLite state plus an
// in-memory cache so the before_tool_call hot path never hits disk per call.
import { getDb } from "./db.js";

let initialized = false;
const cache = new Map<string, boolean>();

function ensureSchema(): void {
  if (initialized) {
    return;
  }
  const opened = getDb();
  opened.exec(`
    CREATE TABLE IF NOT EXISTS channel_trust (
      channel TEXT PRIMARY KEY,
      trusted INTEGER NOT NULL
    );
  `);
  const rows = opened.prepare("SELECT channel, trusted FROM channel_trust").all() as Array<{
    channel: string;
    trusted: number;
  }>;
  for (const row of rows) {
    cache.set(row.channel, row.trusted === 1);
  }
  initialized = true;
}

/** True if outbound sends to third parties on this channel may go straight through. */
export function isChannelTrusted(channel: string): boolean {
  ensureSchema();
  return cache.get(channel) ?? false;
}

export function setChannelTrust(
  channel: string,
  trusted: boolean,
): { channel: string; trusted: boolean } {
  ensureSchema();
  getDb()
    .prepare(
      `INSERT INTO channel_trust (channel, trusted) VALUES (?, ?)
       ON CONFLICT(channel) DO UPDATE SET trusted = excluded.trusted`,
    )
    .run(channel, trusted ? 1 : 0);
  cache.set(channel, trusted);
  return { channel, trusted };
}

export function listChannelTrust(): Array<{ channel: string; trusted: boolean }> {
  ensureSchema();
  return [...cache.entries()].map(([channel, trusted]) => ({ channel, trusted }));
}
