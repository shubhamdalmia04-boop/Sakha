// Orchestrates: list recent Photos library items -> export each not-yet-ingested one to a
// throwaway temp dir -> caption locally via Ollama -> append to the shared memory-ingest
// markdown log (same pattern sakha-memory uses for WhatsApp, so memory_search picks these up
// through the existing extraPaths seam with zero further wiring) -> mark ingested -> delete
// the temp export. Nothing here ever leaves this Mac.
import { mkdtemp, readdir, readFile, rm, mkdir, appendFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { resolveStateDir } from "sakha/plugin-sdk/state-paths";
import { callPhotosHelper } from "./automation-helper.js";
import { captionPhotoLocally } from "./caption.js";
import { isPhotoIngested, markPhotoIngested } from "./ingest-db.js";

type PhotoListItem = { id: string; filename: string; date: string | null };

const MEMORY_LOG_DIR = path.join(resolveStateDir(), "memory-ingest", "photos");

function todayLogPath(): string {
  const today = new Date().toISOString().slice(0, 10);
  return path.join(MEMORY_LOG_DIR, `${today}.md`);
}

async function appendCaptionToLog(item: PhotoListItem, caption: string): Promise<void> {
  await mkdir(MEMORY_LOG_DIR, { recursive: true });
  const logPath = todayLogPath();
  const exists = await readFile(logPath, "utf8").catch(() => null);
  const header = exists ? "" : `# photos — ${new Date().toISOString().slice(0, 10)}\n\n`;
  const dateLabel = item.date ?? "unknown date";
  const line = `- **${item.filename}** (${dateLabel}): ${caption}\n`;
  await appendFile(logPath, header + line, "utf8");
}

async function ingestOne(item: PhotoListItem): Promise<void> {
  const dir = await mkdtemp(path.join(tmpdir(), "sakha-photo-export-"));
  try {
    await callPhotosHelper("export-photo", [item.id, dir]);
    const files = await readdir(dir);
    if (files.length === 0) {
      throw new Error(`photos-macos: export produced no file for photo ${item.id}`);
    }
    const exportedPath = path.join(dir, files[0]);
    const buffer = await readFile(exportedPath);
    const caption = await captionPhotoLocally(buffer.toString("base64"));
    await appendCaptionToLog(item, caption);
    markPhotoIngested(item.id);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export type IngestPhotosResult = {
  scanned: number;
  ingested: number;
  skippedAlreadyIngested: number;
  failed: Array<{ id: string; filename: string; error: string }>;
};

export async function ingestRecentPhotos(limit: number): Promise<IngestPhotosResult> {
  const items = (await callPhotosHelper("list-photos", [String(limit)])) as PhotoListItem[];
  const result: IngestPhotosResult = {
    scanned: items.length,
    ingested: 0,
    skippedAlreadyIngested: 0,
    failed: [],
  };
  for (const item of items) {
    if (isPhotoIngested(item.id)) {
      result.skippedAlreadyIngested++;
      continue;
    }
    try {
      await ingestOne(item);
      result.ingested++;
    } catch (e) {
      result.failed.push({ id: item.id, filename: item.filename, error: String(e) });
    }
  }
  return result;
}
