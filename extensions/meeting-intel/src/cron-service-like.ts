// Minimal structural typing for the real CronService, reached via the `getCron()` method on the
// gateway context passed to the "gateway_start" hook (mirrors extensions/memory-core/src/dreaming.ts's
// own local duck-typed CronServiceLike - core's actual CronJob/CronSchedule types stay internal,
// plugins only need the narrow shape they actually call).
export type CronScheduleAt = { kind: "at"; at: string };
export type CronScheduleEvery = { kind: "every"; everyMs: number };

export type CronAgentTurnPayload = {
  kind: "agentTurn";
  message: string;
  toolsAllow?: string[];
  model?: string;
};

export type CronJobCreate = {
  name: string;
  description?: string;
  schedule: CronScheduleAt | CronScheduleEvery;
  sessionTarget: "isolated";
  wakeMode: "now";
  deleteAfterRun?: boolean;
  payload: CronAgentTurnPayload;
  delivery?:
    | { mode: "none" }
    | { mode: "announce"; channel: string; to: string; accountId?: string };
};

export type CronJobLike = {
  id: string;
  name?: string;
};

export type CronServiceLike = {
  list: (opts?: { includeDisabled?: boolean }) => Promise<CronJobLike[]>;
  add: (input: CronJobCreate) => Promise<unknown>;
};

function resolveCronServiceFromCandidate(candidate: unknown): CronServiceLike | null {
  if (!candidate || typeof candidate !== "object") {
    return null;
  }
  const cron = candidate as Partial<CronServiceLike>;
  if (typeof cron.list !== "function" || typeof cron.add !== "function") {
    return null;
  }
  return cron as CronServiceLike;
}

export function resolveCronServiceFromGatewayContext(
  context: { getCron?: () => unknown } | undefined,
): CronServiceLike | null {
  return resolveCronServiceFromCandidate(context?.getCron?.());
}
