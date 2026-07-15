import { describe, expect, it, vi } from "vitest";
import type { CronJobCreate, CronJobLike, CronServiceLike } from "./cron-service-like.js";
import { ensureMeetingScanCronJob, MEETING_SCAN_CRON_JOB_NAME } from "./meeting-scan-cron.js";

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

describe("ensureMeetingScanCronJob", () => {
  it("registers the recurring scan job when none exists", async () => {
    const cron = makeCron();
    await ensureMeetingScanCronJob(cron);
    expect(cron.added).toHaveLength(1);
    expect(cron.added[0]?.name).toBe(MEETING_SCAN_CRON_JOB_NAME);
    expect(cron.added[0]?.schedule).toEqual({ kind: "every", everyMs: 60 * 60 * 1000 });
    expect(cron.added[0]?.delivery).toEqual({ mode: "none" });
  });

  it("is a no-op when the job already exists", async () => {
    const cron = makeCron([{ id: "existing", name: MEETING_SCAN_CRON_JOB_NAME }]);
    await ensureMeetingScanCronJob(cron);
    expect(cron.added).toHaveLength(0);
  });
});
