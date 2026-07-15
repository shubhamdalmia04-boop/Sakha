// Calendar.app automation via a compiled .app bundle, not raw `osascript`.
//
// Node's own signed binary runs under Apple's hardened runtime without the
// com.apple.security.automation.apple-events entitlement, so any osascript it spawns
// (directly, or via any parent process - Terminal, launchd, Claude.app) is silently
// blocked by macOS: no prompt, no error, just an empty/wrong result. A genuine .app
// bundle launched via Launch Services does not carry this restriction and gets a real
// one-time TCC permission prompt. `open --args` does not reliably deliver argv to a
// compiled JXA applet's run() handler (Apple Events, not process argv), so this talks
// to the helper via fixed request/response JSON files instead.
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile as fsReadFile, rm, writeFile as fsWriteFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { resolveStateDir } from "sakha/plugin-sdk/state-paths";

const execFileAsync = promisify(execFile);

const HELPER_DIR = path.join(resolveStateDir(), "plugins", "calendar-macos", "automation-helper");
const APP_PATH = path.join(HELPER_DIR, "SakhaCalendarHelper.app");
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

function listCalendars() {
  return Application('Calendar').calendars().map((c) => c.name());
}

// e.startDate().toISOString() returns UTC, and the small local model reading the tool
// result has no way to convert it back - it was reading UTC digits as if they were
// already local wall-clock time (e.g. an 8:10am UTC flight got reported as "8:10 AM"
// instead of the correct 1:40 PM IST). Build an ISO string with the real local time
// and an explicit UTC offset instead, so there is no conversion left for the model to
// get wrong.
function toLocalIso(date) {
  const pad = (n) => String(n).padStart(2, '0');
  const offsetMin = -date.getTimezoneOffset();
  const sign = offsetMin >= 0 ? '+' : '-';
  const abs = Math.abs(offsetMin);
  const offset = pad(Math.floor(abs / 60)) + ':' + pad(abs % 60);
  return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate()) +
    'T' + pad(date.getHours()) + ':' + pad(date.getMinutes()) + ':' + pad(date.getSeconds()) +
    sign + offset;
}

function listEvents(days) {
  const cal = Application('Calendar');
  const now = new Date();
  const end = new Date(now.getTime() + Number(days || 7) * 24 * 60 * 60 * 1000);
  const events = [];
  for (const calendar of cal.calendars()) {
    const name = calendar.name();
    let matches;
    try {
      matches = calendar.events.whose({
        _and: [{ startDate: { _greaterThan: now } }, { startDate: { _lessThan: end } }],
      })();
    } catch (e) {
      continue;
    }
    for (const e of matches) {
      events.push({
        calendar: name,
        title: e.summary(),
        start: toLocalIso(e.startDate()),
        end: toLocalIso(e.endDate()),
        location: e.location() || null,
      });
    }
  }
  return events;
}

function addEvent(title, startISO, endISO, calendarName, location) {
  const app = Application('Calendar');
  const calendars = app.calendars();
  const cal = calendarName ? calendars.find((c) => c.name() === calendarName) : calendars[0];
  if (!cal) {
    throw new Error('Calendar not found: ' + (calendarName || '(default)'));
  }
  const newEvent = app.Event({
    summary: title,
    startDate: new Date(startISO),
    endDate: new Date(endISO),
    location: location || '',
  });
  cal.events.push(newEvent);
  return { calendar: cal.name(), title, start: startISO, end: endISO };
}

function handleRequest(req) {
  const { command, args } = req;
  switch (command) {
    case 'list-calendars':
      return listCalendars();
    case 'list-events':
      return listEvents(args[0]);
    case 'add-event':
      return addEvent(args[0], args[1], args[2], args[3], args[4]);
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

export async function callCalendarHelper(command: string, args: string[] = []): Promise<unknown> {
  const run = async () => {
    await ensureHelperApp();
    await rm(RESPONSE_PATH, { force: true });
    await fsWriteFile(REQUEST_PATH, JSON.stringify({ command, args }), "utf8");
    // `open -W` can exit non-zero even when the helper app ran the request and wrote a
    // valid response (observed live) - the response file is the real source of truth,
    // so a non-zero exit alone isn't fatal; only act on it if there's truly no response.
    try {
      await execFileAsync("open", ["-W", "-a", APP_PATH], { timeout: 30_000 });
    } catch {
      // fall through to the response-file check below
    }
    if (!existsSync(RESPONSE_PATH)) {
      throw new Error(`calendar-macos: helper app produced no response for command "${command}"`);
    }
    const raw = await fsReadFile(RESPONSE_PATH, "utf8");
    const parsed = JSON.parse(raw) as { ok: boolean; data?: unknown; error?: string };
    if (!parsed.ok) {
      throw new Error(`calendar-macos: helper app error: ${parsed.error}`);
    }
    return parsed.data;
  };
  const result = chain.then(run, run);
  chain = result.catch(() => {});
  return result;
}
