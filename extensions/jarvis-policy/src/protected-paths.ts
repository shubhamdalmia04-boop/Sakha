// Hard technical floor protecting jarvis-policy's own files (jarvis-spec.md tool-builder
// capability). No agent, regardless of its own manifest's allowedTools, may write/edit a file
// or exec a command referencing jarvis-policy's own source, manifests, state, or the root
// config. This exists specifically so a self-built or self-modifying agent (e.g. the sandboxed
// tool-builder agent) can never weaken its own guardrails, even if it is somehow granted
// write/exec - sandbox isolation is the primary control, this is the independent backstop.
const PROTECTED_PATH_SUBSTRINGS = [
  "extensions/jarvis-policy",
  ".sakha/jarvis/manifests",
  ".sakha/jarvis/", // covers audit db, lockdown state, everything else under jarvis/
  "sakha.json",
] as const;

const FILE_TOOL_NAMES = new Set(["write", "edit", "read"]);

/** Returns the protected substring matched, or undefined if the call is not protected. */
export function findProtectedPathMatch(toolName: string, params: unknown): string | undefined {
  const record = params && typeof params === "object" ? (params as Record<string, unknown>) : {};
  const candidates: string[] = [];
  if (FILE_TOOL_NAMES.has(toolName) && typeof record.path === "string") {
    candidates.push(record.path);
  }
  if (toolName === "apply_patch" && typeof record.input === "string") {
    candidates.push(record.input); // patch envelope carries embedded paths in its hunks
  }
  if (toolName === "exec" && typeof record.command === "string") {
    candidates.push(record.command);
  }
  // Normalize relative traversal attempts (./../../.sakha/jarvis/...) before matching.
  const haystack = candidates.map((candidate) => candidate.replace(/\.\.\//g, "")).join("\n");
  return PROTECTED_PATH_SUBSTRINGS.find((needle) => haystack.includes(needle));
}
