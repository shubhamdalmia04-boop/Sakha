// Hard technical floor against a confused model burning an entire turn on denied tool calls
// without ever replying to the user (jarvis-spec.md incident: a bare "hey" triggered 11+
// hallucinated sessions_spawn attempts with varying nonsense params - none identical, so the
// exact-match tool-loop-guard never caught it - over ~10 minutes, ending in silence with no
// reply ever sent). Unlike the loop guard (same tool + same params), this tracks ANY sequence of
// consecutive denials regardless of which tool or why, since the actual failure mode here is
// "stuck making no progress," not "repeating one specific call." Scoped to `runId` (one agent
// turn), same as the loop guard, so it never affects a healthy multi-tool-call turn that
// eventually succeeds.
export const MAX_CONSECUTIVE_DENIALS = 3;
const MAX_TRACKED_ENTRIES = 500;

const denialCounts = new Map<string, number>();

/** Records a denial for this turn and returns true once the run has been denied
 * MAX_CONSECUTIVE_DENIALS times in a row with no successful call in between. Calls without a
 * runId have no turn to correlate against, so they're never escalated. */
export function recordDenialAndCheckEscalation(runId: string | undefined): boolean {
  if (!runId) {
    return false;
  }
  if (denialCounts.size > MAX_TRACKED_ENTRIES) {
    denialCounts.clear();
  }
  const count = (denialCounts.get(runId) ?? 0) + 1;
  denialCounts.set(runId, count);
  return count > MAX_CONSECUTIVE_DENIALS;
}

/** Resets the streak for this turn - call whenever a tool call is actually allowed through. */
export function resetDenialStreak(runId: string | undefined): void {
  if (!runId) {
    return;
  }
  denialCounts.delete(runId);
}
