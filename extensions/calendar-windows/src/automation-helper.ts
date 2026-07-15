// Outlook calendar automation via PowerShell + COM, mirroring calendar-macos's JXA approach:
// Node spawns a script that drives the native app, reads back structured JSON, and throws on
// {ok:false}. Unlike the macOS helper (which needs a compiled .app + fixed request/response
// files because osacompile's `open --args` doesn't deliver argv), PowerShell gets real argv
// and can just print JSON to stdout - no file-based request/response dance needed.
import { execFile } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const SCRIPTS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "scripts");
const EXEC_TIMEOUT_MS = 30_000;

type HelperResponse = { ok: boolean; data?: unknown; error?: string };

function scriptPath(name: string): string {
  return path.join(SCRIPTS_DIR, name);
}

async function runScript(scriptName: string, args: string[]): Promise<unknown> {
  // -File (not -Command) plus array-form execFile args means every value lands in
  // PowerShell's typed param() binding as a literal string, never shell/script-evaluated -
  // no injection surface regardless of what a title/location string contains.
  const { stdout } = await execFileAsync(
    "powershell.exe",
    [
      "-NoProfile",
      "-NonInteractive",
      "-ExecutionPolicy",
      "Bypass",
      "-File",
      scriptPath(scriptName),
      ...args,
    ],
    { timeout: EXEC_TIMEOUT_MS, windowsHide: true },
  );
  const parsed = JSON.parse(stdout.trim()) as HelperResponse;
  if (!parsed.ok) {
    throw new Error(`calendar-windows: helper script error: ${parsed.error}`);
  }
  return parsed.data;
}

// Serializes helper calls within this process: Outlook COM is effectively single-instance
// per interactive session, so concurrent New-Object -ComObject Outlook.Application calls
// from overlapping tool invocations should be avoided - same reasoning as calendar-macos's
// own promise-chain lock, even though the underlying reason (fixed request/response files)
// doesn't apply here.
let chain: Promise<unknown> = Promise.resolve();

export async function callCalendarHelper(command: string, args: string[] = []): Promise<unknown> {
  const run = async () => {
    switch (command) {
      case "list-events":
        return runScript("list-events.ps1", ["-Days", args[0] ?? "7"]);
      case "add-event": {
        const [title, startISO, endISO, calendarName, location] = args;
        const scriptArgs = [
          "-Title",
          title ?? "",
          "-StartIso",
          startISO ?? "",
          "-EndIso",
          endISO ?? "",
        ];
        if (calendarName) {
          scriptArgs.push("-CalendarName", calendarName);
        }
        if (location) {
          scriptArgs.push("-Location", location);
        }
        return runScript("add-event.ps1", scriptArgs);
      }
      default:
        throw new Error(`calendar-windows: unknown command "${command}"`);
    }
  };
  const result = chain.then(run, run);
  chain = result.catch(() => {});
  return result;
}
