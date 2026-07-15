// Narrow ingestion-pipeline halt (jarvis-spec.md content-scan quarantine pipeline). Structural
// mirror of lockdown-db.ts (single-row durable state + in-memory cache), but a SEPARATE table -
// this only gates scanAndRouteContent's short-circuit path, never before_tool_call, and never
// touches lockdown_state. Engagement only ever happens internally from the malicious-content
// path (see content-scan.ts); there is no public "set" - only "get" (poll) and "clear" (owner
// action after manual review of the quarantined file).
import { getDb } from "./db.js";

export type IngestionHaltState = {
  enabled: boolean;
  engagedAt: string | null;
  source: string | null;
  quarantinedFile: string | null;
  reason: string | null;
};

const DEFAULT_STATE: IngestionHaltState = {
  enabled: false,
  engagedAt: null,
  source: null,
  quarantinedFile: null,
  reason: null,
};

let initialized = false;
let cached: IngestionHaltState = DEFAULT_STATE;

function ensureSchema(): void {
  if (initialized) {
    return;
  }
  const opened = getDb();
  opened.exec(`
    CREATE TABLE IF NOT EXISTS ingestion_halt_state (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      enabled INTEGER NOT NULL,
      engaged_at TEXT,
      source TEXT,
      quarantined_file TEXT,
      reason TEXT
    );
  `);
  const row = opened
    .prepare(
      "SELECT enabled, engaged_at, source, quarantined_file, reason FROM ingestion_halt_state WHERE id = 1",
    )
    .get() as
    | {
        enabled: number;
        engaged_at: string | null;
        source: string | null;
        quarantined_file: string | null;
        reason: string | null;
      }
    | undefined;
  cached = row
    ? {
        enabled: row.enabled === 1,
        engagedAt: row.engaged_at,
        source: row.source,
        quarantinedFile: row.quarantined_file,
        reason: row.reason,
      }
    : DEFAULT_STATE;
  initialized = true;
}

/** Fast, synchronous check for scanAndRouteContent's short-circuit path. */
export function isIngestionHalted(): boolean {
  ensureSchema();
  return cached.enabled;
}

export function getIngestionHaltState(): IngestionHaltState {
  ensureSchema();
  return cached;
}

export function engageIngestionHalt(params: {
  source: string;
  quarantinedFile: string;
  reason: string;
}): IngestionHaltState {
  ensureSchema();
  const next: IngestionHaltState = {
    enabled: true,
    engagedAt: new Date().toISOString(),
    source: params.source,
    quarantinedFile: params.quarantinedFile,
    reason: params.reason,
  };
  getDb()
    .prepare(
      `INSERT INTO ingestion_halt_state (id, enabled, engaged_at, source, quarantined_file, reason)
       VALUES (1, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET enabled = excluded.enabled, engaged_at = excluded.engaged_at,
         source = excluded.source, quarantined_file = excluded.quarantined_file, reason = excluded.reason`,
    )
    .run(1, next.engagedAt, next.source, next.quarantinedFile, next.reason);
  cached = next;
  return cached;
}

export function clearIngestionHalt(): IngestionHaltState {
  ensureSchema();
  getDb()
    .prepare(
      `INSERT INTO ingestion_halt_state (id, enabled, engaged_at, source, quarantined_file, reason)
       VALUES (1, 0, NULL, NULL, NULL, NULL)
       ON CONFLICT(id) DO UPDATE SET enabled = excluded.enabled, engaged_at = excluded.engaged_at,
         source = excluded.source, quarantined_file = excluded.quarantined_file, reason = excluded.reason`,
    )
    .run();
  cached = DEFAULT_STATE;
  return cached;
}
