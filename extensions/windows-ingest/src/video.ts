// Scans a local Videos folder, transcribes each not-yet-ingested clip's audio track via the
// same local Whisper CLI already configured for tools.media.audio (reused directly, not a
// second STT integration), optionally captions 1-2 extracted frames with the same local
// vision model photos.ts uses, and logs results into the shared memory-ingest markdown
// store.
import { execFile } from "node:child_process";
import { mkdtemp, readdir, readFile, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { parseFfprobeCsvFields, runFfmpeg, runFfprobe } from "sakha/plugin-sdk/media-runtime";
import { getRuntimeConfig } from "sakha/plugin-sdk/runtime-config-snapshot";
import {
  materializeWindowsSpawnProgram,
  resolveWindowsSpawnProgram,
} from "sakha/plugin-sdk/windows-spawn";
import { captionImageLocally } from "./caption.js";
import { isItemIngested, markItemIngested } from "./ingest-db.js";
import { appendIngestLogEntry } from "./markdown-log.js";

const execFileAsync = promisify(execFile);

const VIDEO_EXTENSIONS = new Set([".mp4", ".mov", ".mkv", ".avi", ".webm"]);
const FRAME_TIMESTAMPS_SEC = [2, 10];

function defaultVideosDir(): string {
  return path.join(os.homedir(), "Videos");
}

type AudioCliModel = { type: "cli"; command: string; args: string[] };

function resolveAudioCliModel(): AudioCliModel | undefined {
  const cfg = getRuntimeConfig() as {
    tools?: {
      media?: { audio?: { models?: Array<{ type?: string; command?: string; args?: string[] }> } };
    };
  };
  const model = cfg.tools?.media?.audio?.models?.[0];
  if (!model || model.type !== "cli" || !model.command) {
    return undefined;
  }
  return { type: "cli", command: model.command, args: model.args ?? [] };
}

async function transcribeAudioLocally(wavPath: string): Promise<string> {
  const model = resolveAudioCliModel();
  if (!model) {
    throw new Error(
      "windows-ingest: no tools.media.audio CLI model configured for video transcription",
    );
  }
  const args = model.args.map((a) => a.replace(/\{\{\s*MediaPath\s*\}\}/gi, wavPath));
  const spawnProgram = resolveWindowsSpawnProgram({ command: model.command });
  const invocation = materializeWindowsSpawnProgram(spawnProgram, args);
  const { stdout } = await execFileAsync(invocation.command, invocation.argv, {
    shell: invocation.shell,
    windowsHide: invocation.windowsHide,
    timeout: 60_000,
  });
  return stdout.trim();
}

async function extractAudioWav(videoPath: string, outDir: string): Promise<string> {
  const wavPath = path.join(outDir, "audio.wav");
  await runFfmpeg([
    "-y",
    "-i",
    videoPath,
    "-vn",
    "-acodec",
    "pcm_s16le",
    "-ar",
    "16000",
    "-ac",
    "1",
    wavPath,
  ]);
  return wavPath;
}

async function extractFrames(
  videoPath: string,
  outDir: string,
  durationSec: number,
): Promise<string[]> {
  const frames: string[] = [];
  for (const ts of FRAME_TIMESTAMPS_SEC) {
    if (ts >= durationSec) {
      continue;
    }
    const framePath = path.join(outDir, `frame-${ts}.jpg`);
    try {
      await runFfmpeg(["-y", "-ss", String(ts), "-i", videoPath, "-vframes", "1", framePath]);
      frames.push(framePath);
    } catch {
      // A single unextractable frame (e.g. clip shorter than expected) should not fail the
      // whole ingestion - just skip it.
    }
  }
  return frames;
}

async function getDurationSec(videoPath: string): Promise<number> {
  const stdout = await runFfprobe([
    "-v",
    "error",
    "-show_entries",
    "format=duration",
    "-of",
    "csv=p=0",
    videoPath,
  ]);
  const [durationField] = parseFfprobeCsvFields(stdout, 1);
  const seconds = Number.parseFloat(durationField);
  return Number.isFinite(seconds) ? seconds : 0;
}

export type IngestVideoResult = {
  scanned: number;
  ingested: number;
  skippedAlreadyIngested: number;
  failed: Array<{ filename: string; error: string }>;
};

export async function ingestRecentVideos(params: {
  limit: number;
  dir?: string;
}): Promise<IngestVideoResult> {
  const dir = params.dir ?? defaultVideosDir();
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  const files = entries
    .filter((e) => e.isFile() && VIDEO_EXTENSIONS.has(path.extname(e.name).toLowerCase()))
    .map((e) => e.name);

  const withStat = await Promise.all(
    files.map(async (name) => {
      const filePath = path.join(dir, name);
      const info = await stat(filePath);
      return { name, filePath, mtimeMs: info.mtimeMs };
    }),
  );
  withStat.sort((a, b) => b.mtimeMs - a.mtimeMs);
  const candidates = withStat.slice(0, params.limit);

  const result: IngestVideoResult = {
    scanned: candidates.length,
    ingested: 0,
    skippedAlreadyIngested: 0,
    failed: [],
  };

  for (const item of candidates) {
    const itemId = `${item.filePath}::${item.mtimeMs}`;
    if (isItemIngested("video", itemId)) {
      result.skippedAlreadyIngested++;
      continue;
    }
    const tempDir = await mkdtemp(path.join(os.tmpdir(), "sakha-video-ingest-"));
    try {
      const durationSec = await getDurationSec(item.filePath);
      const wavPath = await extractAudioWav(item.filePath, tempDir);
      const transcript = await transcribeAudioLocally(wavPath);

      const framePaths = await extractFrames(item.filePath, tempDir, durationSec);
      const captions: string[] = [];
      for (const framePath of framePaths) {
        try {
          const buffer = await readFile(framePath);
          captions.push(await captionImageLocally(buffer.toString("base64")));
        } catch {
          // A single frame-caption failure should not fail the whole ingestion.
        }
      }

      const dateLabel = new Date(item.mtimeMs).toISOString().slice(0, 10);
      const durationLabel = durationSec > 0 ? `${Math.round(durationSec)}s` : "unknown length";
      const transcriptSummary = transcript.trim().slice(0, 500) || "(no speech detected)";
      const framesLabel = captions.length > 0 ? `; frames: ${captions.join(" / ")}` : "";
      appendIngestLogEntry({
        source: "video",
        line: `- **${item.name}** (${dateLabel}, ${durationLabel}): ${transcriptSummary}${framesLabel}`,
      });
      markItemIngested("video", itemId);
      result.ingested++;
    } catch (err) {
      result.failed.push({
        filename: item.name,
        error: err instanceof Error ? err.message : String(err),
      });
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  }
  return result;
}
