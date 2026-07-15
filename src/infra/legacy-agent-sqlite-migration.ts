// One-time migration for a gap the OpenClaw->Sakha rebrand's state-directory migration left
// open: the directory-level move (~/.openclaw -> ~/.sakha) copied per-file databases verbatim
// under their OLD filenames (openclaw.sqlite, openclaw-agent.sqlite), while runtime code now
// resolves the NEW filenames (sakha.sqlite, sakha-agent.sqlite) with no legacy-filename fallback
// of its own. Every such path silently bootstrapped a fresh, empty database next to the real
// one - real memory index / auth-profile / plugin-state data went unread, not lost. This finds
// those pairs and promotes the legacy file into place, but only when the new file has no real
// content yet, so anything genuinely written since the rename is never overwritten.
import fs from "node:fs";
import path from "node:path";
import { requireNodeSqlite } from "./node-sqlite.js";

/** Tables whose presence/row-count is baseline schema bookkeeping, not user data. */
function isBaselineOnlyTable(table: string): boolean {
  // schema_meta and *_config are generic bookkeeping. FTS5 virtual tables also spawn shadow
  // tables (_data/_idx/_docsize/_content) that hold a nonzero row even in a freshly created,
  // otherwise-empty database - not user content. memory_index_state is this project's own
  // single-row cursor/bookkeeping table for the memory index, confirmed via direct inspection
  // (row count 1 on a database with zero indexed chunks).
  return (
    table === "schema_meta" ||
    table === "memory_index_state" ||
    table.endsWith("_config") ||
    /_fts_(data|idx|docsize|content)$/.test(table)
  );
}

function sqliteHasRealContent(filePath: string): boolean {
  const sqlite = requireNodeSqlite();
  const db = new sqlite.DatabaseSync(filePath, { readOnly: true });
  try {
    const tables = db
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")
      .all() as Array<{ name: string }>;
    for (const { name } of tables) {
      if (isBaselineOnlyTable(name)) {
        continue;
      }
      const row = db.prepare(`SELECT count(*) as c FROM "${name}"`).get() as
        | { c: number }
        | undefined;
      if (row && row.c > 0) {
        return true;
      }
    }
    return false;
  } finally {
    db.close();
  }
}

function moveSidecarsIfPresent(legacyPath: string, targetPath: string): void {
  for (const suffix of ["-wal", "-shm"]) {
    const legacySidecar = `${legacyPath}${suffix}`;
    const targetSidecar = `${targetPath}${suffix}`;
    if (fs.existsSync(legacySidecar) && !fs.existsSync(targetSidecar)) {
      try {
        fs.renameSync(legacySidecar, targetSidecar);
      } catch {
        // Best-effort: a stale WAL/SHM sidecar left behind is not fatal, the main file move is.
      }
    }
  }
}

function promoteLegacySqliteFile(
  legacyPath: string,
  targetPath: string,
  changes: string[],
  warnings: string[],
): void {
  if (!fs.existsSync(legacyPath)) {
    return;
  }
  if (fs.existsSync(targetPath)) {
    let targetHasContent: boolean;
    try {
      targetHasContent = sqliteHasRealContent(targetPath);
    } catch (err) {
      warnings.push(`Could not inspect ${targetPath}; left legacy file in place: ${String(err)}`);
      return;
    }
    if (targetHasContent) {
      // Real writes have already landed in the new file since the rename - do not clobber them.
      // Archive the unmigrated legacy file so it stops being silently ignored, but leave the
      // live database untouched; this needs a human to reconcile, not an automatic overwrite.
      const archivePath = `${legacyPath}.pre-sakha-rename-unmigrated`;
      try {
        fs.renameSync(legacyPath, archivePath);
        warnings.push(
          `${targetPath} already has real data written since the rename; archived unmigrated legacy file to ${archivePath} for manual review.`,
        );
      } catch (err) {
        warnings.push(`Failed archiving ${legacyPath}: ${String(err)}`);
      }
      return;
    }
    const emptyArchivePath = `${targetPath}.empty-pre-migration`;
    try {
      fs.renameSync(targetPath, emptyArchivePath);
    } catch (err) {
      warnings.push(`Failed archiving empty ${targetPath}: ${String(err)}`);
      return;
    }
  }
  try {
    fs.renameSync(legacyPath, targetPath);
    changes.push(`Restored real data: ${legacyPath} -> ${targetPath}`);
    moveSidecarsIfPresent(legacyPath, targetPath);
  } catch (err) {
    warnings.push(`Failed promoting ${legacyPath} -> ${targetPath}: ${String(err)}`);
  }
}

/**
 * Promotes legacy-named per-file SQLite databases (shared state DB, per-agent DBs) into their
 * current canonical filenames under one state-dir root, when the canonical file has no real
 * content yet.
 */
export function migrateLegacyAgentSqliteFiles(stateDir: string): {
  changes: string[];
  warnings: string[];
} {
  const changes: string[] = [];
  const warnings: string[] = [];

  promoteLegacySqliteFile(
    path.join(stateDir, "state", "openclaw.sqlite"),
    path.join(stateDir, "state", "sakha.sqlite"),
    changes,
    warnings,
  );

  const agentsDir = path.join(stateDir, "agents");
  if (fs.existsSync(agentsDir)) {
    for (const entry of fs.readdirSync(agentsDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) {
        continue;
      }
      const agentDir = path.join(agentsDir, entry.name, "agent");
      promoteLegacySqliteFile(
        path.join(agentDir, "openclaw-agent.sqlite"),
        path.join(agentDir, "sakha-agent.sqlite"),
        changes,
        warnings,
      );
    }
  }

  return { changes, warnings };
}
