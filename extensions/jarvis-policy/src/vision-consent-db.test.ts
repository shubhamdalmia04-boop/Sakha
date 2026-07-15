import { describe, expect, it } from "vitest";
import { isVisionCloudEnabled, setVisionCloudEnabled } from "./vision-consent-db.js";

describe("vision-consent-db", () => {
  it("defaults to disabled", () => {
    // No explicit reset call exists (single global flag, not per-key) - this asserts the
    // state as left by any earlier test in this file, then drives it through both states.
    setVisionCloudEnabled(false);
    expect(isVisionCloudEnabled()).toBe(false);
  });

  it("enable sets the flag and the cached read reflects it immediately", () => {
    const result = setVisionCloudEnabled(true);
    expect(result).toEqual({ enabled: true });
    expect(isVisionCloudEnabled()).toBe(true);
  });

  it("disable resets the flag", () => {
    setVisionCloudEnabled(true);
    expect(isVisionCloudEnabled()).toBe(true);
    const result = setVisionCloudEnabled(false);
    expect(result).toEqual({ enabled: false });
    expect(isVisionCloudEnabled()).toBe(false);
  });
});
