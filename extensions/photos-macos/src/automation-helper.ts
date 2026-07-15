// Photos.app automation via a compiled .app bundle, not raw `osascript`.
//
// Node's own signed binary runs under Apple's hardened runtime without the
// com.apple.security.automation.apple-events entitlement, so any osascript it spawns
// (directly, or via any parent process - Terminal, launchd, Claude.app) is silently
// blocked by macOS: no prompt, no error, just an empty/wrong result. A genuine .app
// bundle launched via Launch Services does not carry this restriction and gets a real
// one-time TCC permission prompt. `open --args` does not reliably deliver argv to a
// compiled JXA applet's run() handler (Apple Events, not process argv), so this talks
// to the helper via fixed request/response JSON files instead. See calendar-macos's
// identical helper for the calendar-side counterpart of this same fix.
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile as fsReadFile, rm, writeFile as fsWriteFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { resolveStateDir } from "sakha/plugin-sdk/state-paths";

const execFileAsync = promisify(execFile);

const HELPER_DIR = path.join(resolveStateDir(), "plugins", "photos-macos", "automation-helper");
const APP_PATH = path.join(HELPER_DIR, "SakhaPhotosHelper.app");
const REQUEST_PATH = path.join(HELPER_DIR, "request.json");
const RESPONSE_PATH = path.join(HELPER_DIR, "response.json");
const SOURCE_PATH = path.join(HELPER_DIR, "helper.js");

const HELPER_SOURCE = `
const REQUEST_PATH = ${JSON.stringify(REQUEST_PATH)};
const RESPONSE_PATH = ${JSON.stringify(RESPONSE_PATH)};

function readFile(path) {
  const app = Application.currentApplication();
  app.includeStandardAdditions = true;
  return app.read(Path(path));
}

function writeFile(path, text) {
  const app = Application.currentApplication();
  app.includeStandardAdditions = true;
  const file = app.openForAccess(Path(path), { writePermission: true });
  app.setEof(file, { to: 0 });
  app.write(text, { to: file });
  app.closeAccess(file);
}

function listPhotos(limit) {
  const photos = Application('Photos');
  // Unlike Calendar, Photos.app returns an empty mediaItems() list if it hasn't been
  // actually launched/activated yet - observed live, not just theoretical.
  photos.activate();
  delay(1);
  const items = photos.mediaItems();
  // mediaItems() order is not guaranteed to be recency-sorted (often library/import
  // order) - "recent photos" needs an explicit sort by date before slicing to limit.
  const all = [];
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const d = item.date();
    all.push({
      id: item.id(),
      filename: item.filename(),
      date: d ? d.toISOString() : null,
      _sortKey: d ? d.getTime() : 0,
    });
  }
  all.sort((a, b) => b._sortKey - a._sortKey);
  return all.slice(0, Number(limit || 50)).map(({ _sortKey, ...rest }) => rest);
}

function exportPhoto(itemId, destDir) {
  const photos = Application('Photos');
  const item = photos.mediaItems.byId(itemId);
  photos.export([item], { to: Path(destDir) });
  return { exported: true };
}

function handleRequest(req) {
  const { command, args } = req;
  switch (command) {
    case 'list-photos':
      return listPhotos(args[0]);
    case 'export-photo':
      return exportPhoto(args[0], args[1]);
    default:
      throw new Error('unknown command: ' + command);
  }
}

function run() {
  let result;
  try {
    const req = JSON.parse(readFile(REQUEST_PATH));
    result = { ok: true, data: handleRequest(req) };
  } catch (e) {
    result = { ok: false, error: String(e) };
  }
  writeFile(RESPONSE_PATH, JSON.stringify(result));
}
`;

let ensured: Promise<void> | undefined;

async function ensureHelperApp(): Promise<void> {
  if (!ensured) {
    ensured = (async () => {
      await mkdir(HELPER_DIR, { recursive: true });
      await fsWriteFile(SOURCE_PATH, HELPER_SOURCE, "utf8");
      await rm(APP_PATH, { recursive: true, force: true });
      await execFileAsync("osacompile", ["-l", "JavaScript", "-o", APP_PATH, SOURCE_PATH]);
    })();
  }
  return ensured;
}

// Serializes helper calls within this process: the compiled app reads/writes fixed
// request/response file paths (osacompile's `--args` does not deliver argv to a
// compiled applet's run() handler, so per-call unique paths aren't an option), so
// concurrent calls would race on the same files without this lock.
let chain: Promise<unknown> = Promise.resolve();

export async function callPhotosHelper(command: string, args: string[] = []): Promise<unknown> {
  const run = async () => {
    await ensureHelperApp();
    await rm(RESPONSE_PATH, { force: true });
    await fsWriteFile(REQUEST_PATH, JSON.stringify({ command, args }), "utf8");
    // `open -W` can exit non-zero even when the helper app ran the request and wrote a
    // valid response (observed live on calendar-macos's identical helper) - the response
    // file is the real source of truth, so a non-zero exit alone isn't fatal.
    try {
      await execFileAsync("open", ["-W", "-a", APP_PATH], { timeout: 60_000 });
    } catch {
      // fall through to the response-file check below
    }
    if (!existsSync(RESPONSE_PATH)) {
      throw new Error(`photos-macos: helper app produced no response for command "${command}"`);
    }
    const raw = await fsReadFile(RESPONSE_PATH, "utf8");
    const parsed = JSON.parse(raw) as { ok: boolean; data?: unknown; error?: string };
    if (!parsed.ok) {
      throw new Error(`photos-macos: helper app error: ${parsed.error}`);
    }
    return parsed.data;
  };
  const result = chain.then(run, run);
  chain = result.catch(() => {});
  return result;
}
