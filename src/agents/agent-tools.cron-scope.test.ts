/**
 * Tests cron-triggered tool assembly.
 * Ensures cron runs scope cron tool behavior to self-removal of the current
 * job only.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AnyAgentTool } from "./tools/common.js";

const mocks = vi.hoisted(() => {
  const stubTool = (name: string) =>
    ({
      name,
      label: name,
      displaySummary: name,
      description: name,
      parameters: { type: "object", properties: {} },
      execute: vi.fn(),
    }) satisfies AnyAgentTool;

  return {
    createSakhaToolsOptions: vi.fn(),
    stubTool,
  };
});

vi.mock("./sakha-tools.js", () => ({
  createSakhaTools: (options: unknown) => {
    mocks.createSakhaToolsOptions(options);
    return [mocks.stubTool("cron")];
  },
}));

import "./test-helpers/fast-bash-tools.js";
import "./test-helpers/fast-coding-tools.js";
import { createSakhaCodingTools } from "./agent-tools.js";

function firstSakhaToolsOptions(): { cronSelfRemoveOnlyJobId?: string } | undefined {
  return mocks.createSakhaToolsOptions.mock.calls[0]?.[0] as
    | { cronSelfRemoveOnlyJobId?: string }
    | undefined;
}

describe("createSakhaCodingTools cron scope", () => {
  beforeEach(() => {
    mocks.createSakhaToolsOptions.mockClear();
  });

  it("scopes cron-triggered jobs to self-removal", () => {
    const tools = createSakhaCodingTools({
      trigger: "cron",
      jobId: "job-current",
    });

    expect(tools.map((tool) => tool.name)).toContain("cron");
    expect(firstSakhaToolsOptions()?.cronSelfRemoveOnlyJobId).toBe("job-current");
  });

  it("does not scope non-cron sessions", () => {
    createSakhaCodingTools({
      trigger: "user",
      jobId: "job-current",
    });

    expect(firstSakhaToolsOptions()?.cronSelfRemoveOnlyJobId).toBeUndefined();
  });
});
