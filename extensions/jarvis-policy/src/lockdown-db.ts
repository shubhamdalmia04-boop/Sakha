// Master lockdown flag (jarvis-spec.md Phase 5). Single-row durable state plus an in-memory
// cache: the before_tool_call hook reads the cache on every tool call, so it must never hit
// SQLite per call. The cache is loaded once at plugin startup and updated synchronously
// whenever the flag changes, matching the "no freshness polling on hot paths" rule.
import { getDb } from "./db.js";

export type LockdownState = {
  enabled: boolean;
  engagedAt: string | null;
  engagedBy: string | null;
  reason: string | null;
};

const DEFAULT_STATE: LockdownState = {
  enabled: false,
  engagedAt: null,
  engagedBy: null,
  reason: null,
};

let initialized = false;
let cached: LockdownState = DEFAULT_STATE;

function ensureSchema(): void {
  if (initialized) {
    return;
  }
  const opened = getDb();
  opened.exec(`
    CREATE TABLE IF NOT EXISTS lockdown_state (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      enabled INTEGER NOT NULL,
      engaged_at TEXT,
      engaged_by TEXT,
      reason TEXT
    );
  `);
  const row = opened
    .prepare("SELECT enabled, engaged_at, engaged_by, reason FROM lockdown_state WHERE id = 1")
    .get() as
    | {
        enabled: number;
        engaged_at: string | null;
        engaged_by: string | null;
        reason: string | null;
      }
    | undefined;
  cached = row
    ? {
        enabled: row.enabled === 1,
        engagedAt: row.engaged_at,
        engagedBy: row.engaged_by,
        reason: row.reason,
      }
    : DEFAULT_STATE;
  initialized = true;
}

/** Fast, synchronous check for the before_tool_call hot path. */
export function isLockdownEngaged(): boolean {
  ensureSchema();
  return cached.enabled;
}

export function getLockdownState(): LockdownState {
  ensureSchema();
  return cached;
}

export function setLockdown(params: {
  enabled: boolean;
  engagedBy?: string;
  reason?: string;
}): LockdownState {
  ensureSchema();
  const next: LockdownState = params.enabled
    ? {
        enabled: true,
        engagedAt: new Date().toISOString(),
        engagedBy: params.engagedBy ?? null,
        reason: params.reason ?? null,
      }
    : DEFAULT_STATE;
  getDb()
    .prepare(
      `INSERT INTO lockdown_state (id, enabled, engaged_at, engaged_by, reason) VALUES (1, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET enabled = excluded.enabled, engaged_at = excluded.engaged_at,
         engaged_by = excluded.engaged_by, reason = excluded.reason`,
    )
    .run(next.enabled ? 1 : 0, next.engagedAt, next.engagedBy, next.reason);
  cached = next;
  return cached;
}
