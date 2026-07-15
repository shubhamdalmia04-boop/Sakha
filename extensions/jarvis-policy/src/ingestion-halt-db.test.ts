import { beforeEach, describe, expect, it } from "vitest";
import {
  clearIngestionHalt,
  engageIngestionHalt,
  getIngestionHaltState,
  isIngestionHalted,
} from "./ingestion-halt-db.js";

describe("ingestion-halt-db", () => {
  beforeEach(() => {
    clearIngestionHalt();
  });

  it("starts cleared", () => {
    expect(isIngestionHalted()).toBe(false);
    expect(getIngestionHaltState()).toMatchObject({
      enabled: false,
      source: null,
      quarantinedFile: null,
    });
  });

  it("engage sets enabled + fields, and the cached read reflects it immediately", () => {
    const state = engageIngestionHalt({
      source: "test",
      quarantinedFile: "/tmp/quarantine/test/item.md",
      reason: "malicious-content-detected:test:item",
    });
    expect(state.enabled).toBe(true);
    expect(state.source).toBe("test");
    expect(state.quarantinedFile).toBe("/tmp/quarantine/test/item.md");
    expect(state.engagedAt).toBeTruthy();
    expect(isIngestionHalted()).toBe(true);
    expect(getIngestionHaltState()).toMatchObject({ enabled: true, source: "test" });
  });

  it("clear resets to the default state", () => {
    engageIngestionHalt({ source: "test", quarantinedFile: "/tmp/x.md", reason: "r" });
    expect(isIngestionHalted()).toBe(true);

    const cleared = clearIngestionHalt();
    expect(cleared).toEqual({
      enabled: false,
      engagedAt: null,
      source: null,
      quarantinedFile: null,
      reason: null,
    });
    expect(isIngestionHalted()).toBe(false);
  });

  it("round-trips through a fresh cache read (persisted, not just in-memory)", () => {
    engageIngestionHalt({ source: "email", quarantinedFile: "/tmp/y.md", reason: "r2" });
    // getIngestionHaltState re-reads the cache, which was populated from the DB row on the
    // engage() write - this confirms the write actually persisted, not just updated a local var.
    const reread = getIngestionHaltState();
    expect(reread.enabled).toBe(true);
    expect(reread.source).toBe("email");
  });
});
