// Shared SQLite connection for the meeting-intel plugin's discussion-records state.
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { configureSqliteConnectionPragmas } from "sakha/plugin-sdk/plugin-state-runtime";
import { resolveStateDir } from "sakha/plugin-sdk/state-paths";

let db: DatabaseSync | undefined;

export function getDb(): DatabaseSync {
  if (db) {
    return db;
  }
  const dir = path.join(resolveStateDir(), "plugins", "meeting-intel");
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const dbPath = path.join(dir, "discussions.sqlite");
  const opened = new DatabaseSync(dbPath);
  configureSqliteConnectionPragmas(opened, { busyTimeoutMs: 5_000, synchronous: "NORMAL" });
  db = opened;
  return opened;
}
