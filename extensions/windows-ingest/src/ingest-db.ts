// Tracks which items (mail EntryIDs, photo paths, video paths) have already been ingested,
// so re-running any job doesn't redo local inference (captioning/transcription) on the same
// item twice. One table per source, same shape as photos-macos/src/ingest-db.ts.
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { configureSqliteConnectionPragmas } from "sakha/plugin-sdk/plugin-state-runtime";
import { resolveStateDir } from "sakha/plugin-sdk/state-paths";

type IngestSource = "mail" | "photos" | "video";

let db: DatabaseSync | undefined;

function getDb(): DatabaseSync {
  if (db) {
    return db;
  }
  const dir = path.join(resolveStateDir(), "plugins", "windows-ingest");
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const dbPath = path.join(dir, "ingest.sqlite");
  const opened = new DatabaseSync(dbPath);
  configureSqliteConnectionPragmas(opened, { busyTimeoutMs: 5_000, synchronous: "NORMAL" });
  opened.exec(`
    CREATE TABLE IF NOT EXISTS ingested_items (
      source TEXT NOT NULL,
      item_id TEXT NOT NULL,
      ingested_at TEXT NOT NULL,
      PRIMARY KEY (source, item_id)
    )
  `);
  db = opened;
  return opened;
}

export function isItemIngested(source: IngestSource, itemId: string): boolean {
  const row = getDb()
    .prepare("SELECT 1 FROM ingested_items WHERE source = ? AND item_id = ?")
    .get(source, itemId);
  return row !== undefined;
}

export function markItemIngested(source: IngestSource, itemId: string): void {
  getDb()
    .prepare(
      "INSERT OR REPLACE INTO ingested_items (source, item_id, ingested_at) VALUES (?, ?, ?)",
    )
    .run(source, itemId, new Date().toISOString());
}
