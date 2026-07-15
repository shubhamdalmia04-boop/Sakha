// The `schedule_meeting_recap` tool (Meeting Intelligence Phase 4): schedules a one-off cron
// job that fires shortly before a known upcoming meeting, pulls past discussion history for the
// named person, and speaks + messages a recap. Callable directly by the owner ("schedule a recap
// for my meeting with X tomorrow") and by meeting-intel's own periodic scan job (both run under
// main's tool policy - there is no separate agent identity for the scan, see index.ts).
import { createHash } from "node:crypto";
import { Type } from "typebox";
import type { CronServiceLike } from "./cron-service-like.js";

const DEFAULT_RECAP_MINUTES_BEFORE = 30;

const ScheduleMeetingRecapSchema = Type.Object(
  {
    personName: Type.String({ description: "Who the upcoming meeting is with." }),
    meetingTitle: Type.String({ description: "Calendar event title, for context in the recap." }),
    meetingStartIso: Type.String({ description: "ISO 8601 timestamp of the meeting start." }),
    recapMinutesBefore: Type.Optional(
      Type.Integer({
        minimum: 1,
        maximum: 1440,
        description: "Minutes before the meeting to speak the recap. Defaults to 30.",
      }),
    ),
  },
  { additionalProperties: false },
);

export function recapJobName(meetingTitle: string, meetingStartIso: string): string {
  const hash = createHash("sha256")
    .update(`${meetingTitle}|${meetingStartIso}`)
    .digest("hex")
    .slice(0, 12);
  return `meeting-intel-recap-${hash}`;
}

function buildRecapPrompt(personName: string, meetingTitle: string): string {
  // Deliberately does NOT tell the model to call the `message` tool: an isolated cron turn has no
  // live requester to reply to, so an explicit-target message send hits jarvis-policy's
  // third-party-send guard (confirmed live - a first attempt that called `message` here was
  // denied with "third-party-send-untrusted-channel"). The cron job's own `delivery.announce`
  // (channel/to already pinned by scheduleMeetingRecap) delivers this turn's final text reply
  // instead - no message tool call needed.
  return (
    `You are about to have a meeting "${meetingTitle}" with ${personName} shortly. ` +
    `Call query_discussions for personName "${personName}" to recall past discussions with them. ` +
    `Speak a short recap via the tts tool covering what was previously discussed and concluded, ` +
    `and flag anything that might conflict with what's likely being discussed again (best-effort - ` +
    `you don't know this meeting's actual agenda, so frame it as "here's what we discussed last ` +
    `time, heads up if anything's changed" rather than a definite conflict). Your final reply text ` +
    `(not a tool call) should be that same short recap - it will be delivered directly, do not call ` +
    `the message tool. If there are no past discussions on file, say so briefly and do not ` +
    `fabricate history.`
  );
}

export async function scheduleMeetingRecap(params: {
  cron: CronServiceLike;
  personName: string;
  meetingTitle: string;
  meetingStartIso: string;
  recapMinutesBefore?: number;
  ownerChannel: { channel: string; to: string };
}): Promise<{ scheduled: boolean; jobName: string; reason?: string }> {
  const jobName = recapJobName(params.meetingTitle, params.meetingStartIso);
  const existing = await params.cron.list();
  if (existing.some((job) => job.name === jobName)) {
    return { scheduled: false, jobName, reason: "already scheduled" };
  }

  const meetingStartMs = Date.parse(params.meetingStartIso);
  if (Number.isNaN(meetingStartMs)) {
    return { scheduled: false, jobName, reason: "invalid meetingStartIso" };
  }
  const minutesBefore = params.recapMinutesBefore ?? DEFAULT_RECAP_MINUTES_BEFORE;
  const atMs = meetingStartMs - minutesBefore * 60_000;
  if (atMs <= Date.now()) {
    return { scheduled: false, jobName, reason: "recap time is already in the past" };
  }

  await params.cron.add({
    name: jobName,
    description: `Meeting Intelligence: pre-meeting recap for "${params.meetingTitle}" with ${params.personName}`,
    schedule: { kind: "at", at: new Date(atMs).toISOString() },
    sessionTarget: "isolated",
    wakeMode: "now",
    deleteAfterRun: true,
    payload: {
      kind: "agentTurn",
      message: buildRecapPrompt(params.personName, params.meetingTitle),
      toolsAllow: ["query_discussions", "tts"],
    },
    delivery: {
      mode: "announce",
      channel: params.ownerChannel.channel,
      to: params.ownerChannel.to,
    },
  });
  return { scheduled: true, jobName };
}

export function createScheduleMeetingRecapTool(params: {
  getCron: () => CronServiceLike | null;
  ownerChannel: { channel: string; to: string };
}) {
  return {
    name: "schedule_meeting_recap",
    label: "Schedule Meeting Recap",
    description:
      "Schedule a one-off spoken + messaged recap shortly before an upcoming meeting with a known person, pulled from past discussion history. Safe to call more than once for the same meeting - already-scheduled recaps are not duplicated.",
    parameters: ScheduleMeetingRecapSchema,
    async execute(_toolCallId: string, args: unknown) {
      const p = args as {
        personName: string;
        meetingTitle: string;
        meetingStartIso: string;
        recapMinutesBefore?: number;
      };
      const cron = params.getCron();
      if (!cron) {
        return {
          content: [
            {
              type: "text" as const,
              text: "Cron service is unavailable right now; could not schedule the recap.",
            },
          ],
          details: { scheduled: false },
        };
      }
      const result = await scheduleMeetingRecap({
        cron,
        personName: p.personName,
        meetingTitle: p.meetingTitle,
        meetingStartIso: p.meetingStartIso,
        recapMinutesBefore: p.recapMinutesBefore,
        ownerChannel: params.ownerChannel,
      });
      const text = result.scheduled
        ? `Recap scheduled for "${p.meetingTitle}" with ${p.personName}, ${p.recapMinutesBefore ?? DEFAULT_RECAP_MINUTES_BEFORE} minutes before.`
        : `Recap not scheduled: ${result.reason}.`;
      return { content: [{ type: "text" as const, text }], details: result };
    },
  };
}
