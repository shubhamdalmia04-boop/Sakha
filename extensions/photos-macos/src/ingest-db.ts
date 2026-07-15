// Tracks which Photos library items have already been captioned, so re-running
// ingestion doesn't re-caption (and re-burn local inference time on) the same photos.
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { configureSqliteConnectionPragmas } from "sakha/plugin-sdk/plugin-state-runtime";
import { resolveStateDir } from "sakha/plugin-sdk/state-paths";

let db: DatabaseSync | undefined;

function getDb(): DatabaseSync {
  if (db) {
    return db;
  }
  const dir = path.join(resolveStateDir(), "plugins", "photos-macos");
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const dbPath = path.join(dir, "ingest.sqlite");
  const opened = new DatabaseSync(dbPath);
  configureSqliteConnectionPragmas(opened, { busyTimeoutMs: 5_000, synchronous: "NORMAL" });
  opened.exec(`
    CREATE TABLE IF NOT EXISTS ingested_photos (
      photo_id TEXT PRIMARY KEY,
      ingested_at TEXT NOT NULL
    )
  `);
  db = opened;
  return opened;
}

export function isPhotoIngested(photoId: string): boolean {
  const row = getDb().prepare("SELECT 1 FROM ingested_photos WHERE photo_id = ?").get(photoId);
  return row !== undefined;
}

export function markPhotoIngested(photoId: string): void {
  getDb()
    .prepare("INSERT OR REPLACE INTO ingested_photos (photo_id, ingested_at) VALUES (?, ?)")
    .run(photoId, new Date().toISOString());
}
