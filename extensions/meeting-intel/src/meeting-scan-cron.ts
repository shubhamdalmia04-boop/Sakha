// Registers (idempotently) the recurring cron job that periodically scans upcoming calendar
// events for known people and schedules pre-meeting recaps. Runs as an isolated agent turn under
// main's own tool policy (no separate agent identity - see index.ts for why), narrowly scoped via
// payload.toolsAllow so a confused model can only read the calendar/discussion history and
// schedule a recap, nothing else.
import type { CronServiceLike } from "./cron-service-like.js";

export const MEETING_SCAN_CRON_JOB_NAME = "meeting-intel-periodic-scan";
// Hourly was too aggressive on this CPU-only host: every run's model call stalled past the
// stuck-session watchdog (~370s) and got force-aborted, wasting the machine's single Ollama
// inference slot and starving concurrent user-facing requests (observed live - a user
// calendar_events call queued behind a stuck scan and was itself aborted). A pre-meeting
// recap has no need for hourly polling; every 4 hours still catches same-day meetings early.
const SCAN_INTERVAL_MS = 4 * 60 * 60 * 1000;

const SCAN_PROMPT =
  "Call calendar_events to list events in the next 24 hours. For each event, check whether its " +
  "title or location text plausibly names someone you have past discussion records for - call " +
  "query_discussions to check. Only for genuine, confident name matches (not vague guesses), call " +
  "schedule_meeting_recap with that person's name, the event title, and its ISO start time. It is " +
  "safe to call schedule_meeting_recap more than once for the same meeting; already-scheduled " +
  "recaps are not duplicated. If no events match, do nothing further.";

/** Ensures the periodic scan cron job exists; a no-op if it was already registered. */
export async function ensureMeetingScanCronJob(cron: CronServiceLike): Promise<void> {
  const existing = await cron.list();
  if (existing.some((job) => job.name === MEETING_SCAN_CRON_JOB_NAME)) {
    return;
  }
  await cron.add({
    name: MEETING_SCAN_CRON_JOB_NAME,
    description: "Meeting Intelligence: periodic scan for upcoming meetings with known people",
    schedule: { kind: "every", everyMs: SCAN_INTERVAL_MS },
    sessionTarget: "isolated",
    wakeMode: "now",
    payload: {
      kind: "agentTurn",
      message: SCAN_PROMPT,
      toolsAllow: ["calendar_events", "query_discussions", "schedule_meeting_recap"],
      // toolsAllow already trims the tool schema to 3 entries, but main's full SOUL.md/IDENTITY.md
      // system prompt still applies on this session - too costly for qwen2.5:7b's prompt-eval
      // time on CPU-only hardware. This scan doesn't need main's full reasoning weight.
      model: "ollama/qwen2.5:3b",
    },
    delivery: { mode: "none" },
  });
}
