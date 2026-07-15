import { beforeEach, describe, expect, it } from "vitest";
import { recordDenialAndCheckEscalation, resetDenialStreak } from "./consecutive-denial-guard.js";

describe("consecutive-denial-guard", () => {
  const runId = "test-run-1";

  beforeEach(() => {
    resetDenialStreak(runId);
  });

  it("does not escalate on the first few denials", () => {
    expect(recordDenialAndCheckEscalation(runId)).toBe(false);
    expect(recordDenialAndCheckEscalation(runId)).toBe(false);
    expect(recordDenialAndCheckEscalation(runId)).toBe(false);
  });

  it("escalates once the streak exceeds the threshold", () => {
    recordDenialAndCheckEscalation(runId);
    recordDenialAndCheckEscalation(runId);
    recordDenialAndCheckEscalation(runId);
    expect(recordDenialAndCheckEscalation(runId)).toBe(true);
  });

  it("keeps escalating on further denials once past the threshold", () => {
    for (let i = 0; i < 3; i++) {
      recordDenialAndCheckEscalation(runId);
    }
    expect(recordDenialAndCheckEscalation(runId)).toBe(true);
    expect(recordDenialAndCheckEscalation(runId)).toBe(true);
  });

  it("reset clears the streak, so escalation requires a fresh run of denials", () => {
    for (let i = 0; i < 4; i++) {
      recordDenialAndCheckEscalation(runId);
    }
    expect(recordDenialAndCheckEscalation(runId)).toBe(true);

    resetDenialStreak(runId);
    expect(recordDenialAndCheckEscalation(runId)).toBe(false);
  });

  it("tracks separate runIds independently", () => {
    recordDenialAndCheckEscalation("run-a");
    recordDenialAndCheckEscalation("run-a");
    recordDenialAndCheckEscalation("run-a");
    expect(recordDenialAndCheckEscalation("run-a")).toBe(true);

    // A different runId starts fresh, unaffected by run-a's streak.
    expect(recordDenialAndCheckEscalation("run-b")).toBe(false);
  });

  it("calls without a runId are never tracked or escalated", () => {
    for (let i = 0; i < 10; i++) {
      expect(recordDenialAndCheckEscalation(undefined)).toBe(false);
    }
  });

  it("reset on an unknown/never-denied runId is a safe no-op", () => {
    expect(() => resetDenialStreak("never-seen-run")).not.toThrow();
  });
});
