// Shared SQLite connection for the jarvis-policy plugin's state (audit log, lockdown flag).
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
  const dir = path.join(resolveStateDir(), "plugins", "jarvis-policy");
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const dbPath = path.join(dir, "audit.sqlite");
  const opened = new DatabaseSync(dbPath);
  configureSqliteConnectionPragmas(opened, { busyTimeoutMs: 5_000, synchronous: "NORMAL" });
  db = opened;
  return opened;
}
