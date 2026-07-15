// Generalizes sakha-memory/src/channel-log.ts's append-with-header pattern to arbitrary
// ~/.sakha/memory-ingest/<source>/ subdirectories, shared by the mail/photos/video jobs in
// this plugin. Writing here is the entire integration with memory_search - any .md file under
// memory-ingest/ is auto-indexed via agents.defaults.memorySearch.extraPaths, zero further
// wiring per source (same seam sakha-memory and photos-macos already use).
import fs from "node:fs";
import path from "node:path";
import { resolveStateDir } from "sakha/plugin-sdk/state-paths";

function ingestDir(source: string): string {
  return path.join(resolveStateDir(), "memory-ingest", source);
}

function todayFilePath(source: string): string {
  const iso = new Date().toISOString().slice(0, 10);
  return path.join(ingestDir(source), `${iso}.md`);
}

/** Appends one line to today's log file for `source`, creating a header on first write. */
export function appendIngestLogEntry(params: { source: string; line: string }): void {
  const dir = ingestDir(params.source);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const filePath = todayFilePath(params.source);
  const isNewFile = !fs.existsSync(filePath);
  const header = isNewFile
    ? `# ${params.source} — ${new Date().toISOString().slice(0, 10)}\n\n`
    : "";
  fs.appendFileSync(filePath, `${header}${params.line.trimEnd()}\n`, { mode: 0o600 });
}
