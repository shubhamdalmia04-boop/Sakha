// Scans a local Pictures folder and captions any not-yet-ingested image with a local Ollama
// vision model, logging results into the shared memory-ingest markdown store - same output
// shape as extensions/photos-macos/src/ingest.ts (both write memory-ingest/photos/, so
// captions read identically regardless of which OS ingested them). Unlike macOS, this needs
// no automation helper at all: Windows has no Photos-app automation API to block on (the
// blocker that stalled photo ingestion on macOS - see photos-macos plugin notes), so a plain
// filesystem scan is both simpler and more reliable than what macOS could do.
import { readdir, readFile, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { captionImageLocally } from "./caption.js";
import { isItemIngested, markItemIngested } from "./ingest-db.js";
import { appendIngestLogEntry } from "./markdown-log.js";

const IMAGE_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".heic", ".gif", ".bmp", ".webp"]);

function defaultPicturesDir(): string {
  return path.join(os.homedir(), "Pictures");
}

export type IngestPhotosResult = {
  scanned: number;
  ingested: number;
  skippedAlreadyIngested: number;
  failed: Array<{ filename: string; error: string }>;
};

export async function ingestRecentPhotos(params: {
  limit: number;
  dir?: string;
}): Promise<IngestPhotosResult> {
  const dir = params.dir ?? defaultPicturesDir();
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  const files = entries
    .filter((e) => e.isFile() && IMAGE_EXTENSIONS.has(path.extname(e.name).toLowerCase()))
    .map((e) => e.name);

  const result: IngestPhotosResult = {
    scanned: 0,
    ingested: 0,
    skippedAlreadyIngested: 0,
    failed: [],
  };
  // Newest-first by mtime, capped at `limit` - mirrors photos-macos's "most recent N" semantics.
  const withStat = await Promise.all(
    files.map(async (name) => {
      const filePath = path.join(dir, name);
      const info = await stat(filePath);
      return { name, filePath, mtimeMs: info.mtimeMs };
    }),
  );
  withStat.sort((a, b) => b.mtimeMs - a.mtimeMs);
  const candidates = withStat.slice(0, params.limit);
  result.scanned = candidates.length;

  for (const item of candidates) {
    // Dedupe key includes mtime: if the file is replaced/edited, it gets recaptioned.
    const itemId = `${item.filePath}::${item.mtimeMs}`;
    if (isItemIngested("photos", itemId)) {
      result.skippedAlreadyIngested++;
      continue;
    }
    try {
      const buffer = await readFile(item.filePath);
      const caption = await captionImageLocally(buffer.toString("base64"));
      // File mtime is used as the photo date - Windows has no built-in EXIF reader available
      // here without a new dependency, and this is a reasonable proxy for "when ingested."
      const dateLabel = new Date(item.mtimeMs).toISOString().slice(0, 10);
      appendIngestLogEntry({
        source: "photos",
        line: `- **${item.name}** (${dateLabel}): ${caption}`,
      });
      markItemIngested("photos", itemId);
      result.ingested++;
    } catch (err) {
      result.failed.push({
        filename: item.name,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
  return result;
}
