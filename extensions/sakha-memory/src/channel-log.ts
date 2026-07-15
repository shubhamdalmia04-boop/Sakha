// Appends channel conversation turns as structured daily Markdown notes under
// ~/.sakha/memory-ingest/<channelId>/YYYY-MM-DD.md. These directories are indexed via
// agents.defaults.memorySearch.extraPaths, so memory_search can recall past conversations the
// same way it recalls MEMORY.md/memory/*.md (jarvis-spec.md Phase 9, "local memory ingestion").
import fs from "node:fs";
import path from "node:path";
import { resolveStateDir } from "sakha/plugin-sdk/state-paths";

function ingestDir(channelId: string): string {
  return path.join(resolveStateDir(), "memory-ingest", channelId);
}

function dayFilePath(channelId: string, date: Date): string {
  const iso = date.toISOString().slice(0, 10);
  return path.join(ingestDir(channelId), `${iso}.md`);
}

function formatTime(date: Date): string {
  return date.toTimeString().slice(0, 5);
}

/** Appends one conversation turn. Creates the day file (with a header) on first write. */
export function appendChannelLogEntry(params: {
  channelId: string;
  direction: "inbound" | "outbound";
  counterpart: string;
  content: string;
  timestampMs?: number;
}): void {
  const date = params.timestampMs ? new Date(params.timestampMs) : new Date();
  const dir = ingestDir(params.channelId);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const filePath = dayFilePath(params.channelId, date);
  const isNewFile = !fs.existsSync(filePath);
  const header = isNewFile ? `# ${params.channelId} — ${date.toISOString().slice(0, 10)}\n\n` : "";
  const arrow = params.direction === "inbound" ? "from" : "to";
  const line = `- **${formatTime(date)}** ${params.direction} ${arrow} ${params.counterpart}: ${params.content.replace(/\n/g, " ").trim()}\n`;
  fs.appendFileSync(filePath, `${header}${line}`, { mode: 0o600 });
}
