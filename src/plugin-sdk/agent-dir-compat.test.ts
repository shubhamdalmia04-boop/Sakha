/**
 * Tests agent directory compatibility helpers.
 */
import { describe, expect, it } from "vitest";
import { resolveSakhaAgentDir } from "./agent-dir-compat.js";

describe("resolveSakhaAgentDir", () => {
  it("keeps the shipped Pi env alias for deprecated plugin SDK callers", () => {
    expect(
      resolveSakhaAgentDir({
        PI_CODING_AGENT_DIR: "/tmp/sakha-legacy-agent",
      }),
    ).toBe("/tmp/sakha-legacy-agent");
  });

  it("prefers the Sakha env override over the deprecated Pi alias", () => {
    expect(
      resolveSakhaAgentDir({
        SAKHA_AGENT_DIR: "/tmp/sakha-agent",
        PI_CODING_AGENT_DIR: "/tmp/sakha-legacy-agent",
      }),
    ).toBe("/tmp/sakha-agent");
  });
});
