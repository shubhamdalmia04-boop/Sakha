// Hard technical floor against runaway repeated tool calls within one agent turn (jarvis-spec.md
// Phase 9 incident: a small local model called web_search 30+ times with the identical query in a
// single turn, single-handedly overflowing the context window). A SOUL.md prompt nudge ("one
// search is usually enough") was tried first and was not reliable enough for this model size -
// this is a hard block, not a suggestion. Scoped to `runId` (one agent turn), not session or time,
// so it never affects legitimate repeated calls across separate turns.
const MAX_IDENTICAL_CALLS_PER_TURN = 2;
const MAX_TRACKED_ENTRIES = 500;

const callCounts = new Map<string, number>();

function callKey(runId: string, toolName: string, params: unknown): string {
  return `${runId}\0${toolName}\0${JSON.stringify(params)}`;
}

/**
 * Records this tool call and returns true if the exact same tool+params has already been called
 * more than MAX_IDENTICAL_CALLS_PER_TURN times within the same turn (`runId`). Calls without a
 * runId (e.g. some cron/heartbeat paths) have no turn to correlate against, so they're allowed.
 */
export function isRepeatedToolCallLoop(params: {
  runId?: string;
  toolName: string;
  toolParams: unknown;
}): boolean {
  if (!params.runId) {
    return false;
  }
  if (callCounts.size > MAX_TRACKED_ENTRIES) {
    callCounts.clear();
  }
  const key = callKey(params.runId, params.toolName, params.toolParams);
  const count = (callCounts.get(key) ?? 0) + 1;
  callCounts.set(key, count);
  return count > MAX_IDENTICAL_CALLS_PER_TURN;
}
