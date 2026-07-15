// Matrix tests cover device health plugin behavior.
import { describe, expect, it } from "vitest";
import { isSakhaManagedMatrixDevice, summarizeMatrixDeviceHealth } from "./device-health.js";

describe("matrix device health", () => {
  it("detects Sakha-managed device names", () => {
    expect(isSakhaManagedMatrixDevice("Sakha Gateway")).toBe(true);
    expect(isSakhaManagedMatrixDevice("Sakha Debug")).toBe(true);
    expect(isSakhaManagedMatrixDevice("Element iPhone")).toBe(false);
    expect(isSakhaManagedMatrixDevice(null)).toBe(false);
  });

  it("summarizes stale Sakha-managed devices separately from the current device", () => {
    const summary = summarizeMatrixDeviceHealth([
      {
        deviceId: "du314Zpw3A",
        displayName: "Sakha Gateway",
        current: true,
      },
      {
        deviceId: "BritdXC6iL",
        displayName: "Sakha Gateway",
        current: false,
      },
      {
        deviceId: "G6NJU9cTgs",
        displayName: "Sakha Debug",
        current: false,
      },
      {
        deviceId: "phone123",
        displayName: "Element iPhone",
        current: false,
      },
    ]);

    expect(summary).toEqual({
      currentDeviceId: "du314Zpw3A",
      currentOpenClawDevices: [
        {
          deviceId: "du314Zpw3A",
          displayName: "Sakha Gateway",
          current: true,
        },
      ],
      staleOpenClawDevices: [
        {
          deviceId: "BritdXC6iL",
          displayName: "Sakha Gateway",
          current: false,
        },
        {
          deviceId: "G6NJU9cTgs",
          displayName: "Sakha Debug",
          current: false,
        },
      ],
    });
  });
});
