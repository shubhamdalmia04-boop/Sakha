// Launchd current service tests cover resolving active macOS service labels.
import { describe, expect, it } from "vitest";
import { isCurrentProcessLaunchdServiceLabel } from "./launchd-current-service.js";

describe("isCurrentProcessLaunchdServiceLabel", () => {
  it("matches launchd-provided service labels", () => {
    expect(
      isCurrentProcessLaunchdServiceLabel("ai.sakha.gateway", {
        LAUNCH_JOB_LABEL: "ai.sakha.gateway",
      }),
    ).toBe(true);
  });

  it("falls back to Sakha service markers when XPC_SERVICE_NAME is inherited", () => {
    expect(
      isCurrentProcessLaunchdServiceLabel("ai.sakha.gateway", {
        XPC_SERVICE_NAME: "0",
        SAKHA_SERVICE_MARKER: "sakha",
        SAKHA_SERVICE_KIND: "gateway",
        SAKHA_LAUNCHD_LABEL: "ai.sakha.gateway",
      }),
    ).toBe(true);
  });

  it("preserves label-only fallback when launchd exposes no label variables", () => {
    expect(
      isCurrentProcessLaunchdServiceLabel("ai.sakha.gateway", {
        SAKHA_LAUNCHD_LABEL: "ai.sakha.gateway",
      }),
    ).toBe(true);
  });

  it("can require service markers for label-only fallback", () => {
    expect(
      isCurrentProcessLaunchdServiceLabel(
        "ai.sakha.gateway",
        {
          SAKHA_LAUNCHD_LABEL: "ai.sakha.gateway",
        },
        { allowConfiguredLabelFallback: false },
      ),
    ).toBe(false);
  });

  it("does not treat unrelated inherited launchd labels as current services", () => {
    expect(
      isCurrentProcessLaunchdServiceLabel("ai.sakha.gateway", {
        XPC_SERVICE_NAME: "0",
        SAKHA_LAUNCHD_LABEL: "ai.sakha.gateway",
      }),
    ).toBe(false);
  });
});
