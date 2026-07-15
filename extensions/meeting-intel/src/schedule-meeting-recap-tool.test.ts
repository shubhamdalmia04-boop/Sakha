import { describe, expect, it, vi } from "vitest";
import type { CronJobCreate, CronJobLike, CronServiceLike } from "./cron-service-like.js";
import { recapJobName, scheduleMeetingRecap } from "./schedule-meeting-recap-tool.js";

function makeCron(existing: CronJobLike[] = []): CronServiceLike & { added: CronJobCreate[] } {
  const added: CronJobCreate[] = [];
  return {
    added,
    list: vi.fn(async () => existing),
    add: vi.fn(async (input: CronJobCreate) => {
      added.push(input);
      return { id: "job-1" };
    }),
  };
}

describe("recapJobName", () => {
  it("is deterministic for the same title+start, and differs for different inputs", () => {
    const a = recapJobName("Meeting with Priya", "2026-08-01T10:00:00.000Z");
    const b = recapJobName("Meeting with Priya", "2026-08-01T10:00:00.000Z");
    const c = recapJobName("Meeting with Priya", "2026-08-02T10:00:00.000Z");
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(a).toMatch(/^meeting-intel-recap-[0-9a-f]{12}$/);
  });
});

describe("scheduleMeetingRecap", () => {
  const ownerChannel = { channel: "whatsapp", to: "+15555550100" };
  const futureIso = new Date(Date.now() + 60 * 60 * 1000).toISOString(); // 1h out

  it("schedules a new recap job for a future meeting", async () => {
    const cron = makeCron();
    const result = await scheduleMeetingRecap({
      cron,
      personName: "Priya",
      meetingTitle: "Vendor sync",
      meetingStartIso: futureIso,
      ownerChannel,
    });
    expect(result.scheduled).toBe(true);
    expect(cron.added).toHaveLength(1);
    expect(cron.added[0]?.schedule.kind).toBe("at");
    expect(cron.added[0]?.deleteAfterRun).toBe(true);
    expect(cron.added[0]?.delivery).toEqual({
      mode: "announce",
      channel: "whatsapp",
      to: "+15555550100",
    });
  });

  it("does not duplicate an already-scheduled recap", async () => {
    const jobName = recapJobName("Vendor sync", futureIso);
    const cron = makeCron([{ id: "existing", name: jobName }]);
    const result = await scheduleMeetingRecap({
      cron,
      personName: "Priya",
      meetingTitle: "Vendor sync",
      meetingStartIso: futureIso,
      ownerChannel,
    });
    expect(result.scheduled).toBe(false);
    expect(result.reason).toBe("already scheduled");
    expect(cron.added).toHaveLength(0);
  });

  it("refuses to schedule when the recap time has already passed", async () => {
    const cron = makeCron();
    const pastIso = new Date(Date.now() + 5 * 60 * 1000).toISOString(); // 5 min out
    const result = await scheduleMeetingRecap({
      cron,
      personName: "Priya",
      meetingTitle: "Too soon",
      meetingStartIso: pastIso,
      recapMinutesBefore: 30, // recap time = 25 min ago
      ownerChannel,
    });
    expect(result.scheduled).toBe(false);
    expect(result.reason).toBe("recap time is already in the past");
    expect(cron.added).toHaveLength(0);
  });

  it("refuses to schedule on an invalid meetingStartIso", async () => {
    const cron = makeCron();
    const result = await scheduleMeetingRecap({
      cron,
      personName: "Priya",
      meetingTitle: "Bad date",
      meetingStartIso: "not-a-date",
      ownerChannel,
    });
    expect(result.scheduled).toBe(false);
    expect(result.reason).toBe("invalid meetingStartIso");
  });
});
