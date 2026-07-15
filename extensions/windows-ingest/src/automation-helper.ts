// Outlook mail automation via PowerShell + COM - same pattern as calendar-windows's own
// automation-helper.ts (kept as a separate copy rather than a cross-import: the extensions
// boundary rule forbids reaching into another plugin's src/**). Node spawns a script with
// -File (never -Command) and array-form execFile args, reads JSON from stdout, throws on
// {ok:false}.
import { execFile } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const SCRIPTS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "scripts");
const EXEC_TIMEOUT_MS = 30_000;

type HelperResponse = { ok: boolean; data?: unknown; error?: string };

// Serializes Outlook COM calls within this process - same reasoning as calendar-windows's
// lock (Outlook COM is effectively single-instance per interactive session).
let chain: Promise<unknown> = Promise.resolve();

export async function runOutlookScript(scriptName: string, args: string[]): Promise<unknown> {
  const run = async () => {
    const { stdout } = await execFileAsync(
      "powershell.exe",
      [
        "-NoProfile",
        "-NonInteractive",
        "-ExecutionPolicy",
        "Bypass",
        "-File",
        path.join(SCRIPTS_DIR, scriptName),
        ...args,
      ],
      { timeout: EXEC_TIMEOUT_MS, windowsHide: true },
    );
    const parsed = JSON.parse(stdout.trim()) as HelperResponse;
    if (!parsed.ok) {
      throw new Error(`windows-ingest: helper script error: ${parsed.error}`);
    }
    return parsed.data;
  };
  const result = chain.then(run, run);
  chain = result.catch(() => {});
  return result;
}
