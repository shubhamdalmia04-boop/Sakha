// Sakha MCP tools tests cover core tool server startup and registration.
import { describe, expect, it } from "vitest";
import { createPluginToolsMcpHandlers } from "./plugin-tools-handlers.js";
import {
  SAKHA_TOOLS_MCP_AGENT_SESSION_KEY_ENV,
  resolveSakhaToolsForMcp,
  resolveSakhaToolsMcpAgentSessionKey,
} from "./sakha-tools-serve.js";

describe("Sakha tools MCP server", () => {
  it("exposes cron", async () => {
    const handlers = createPluginToolsMcpHandlers(
      resolveSakhaToolsForMcp({ agentSessionKey: "agent:worker:main" }),
    );

    const listed = await handlers.listTools();
    expect(listed.tools.map((tool) => tool.name)).toContain("cron");
  });

  it("requires the managed bridge to pass a real agent session key", () => {
    expect(() => resolveSakhaToolsForMcp({ agentSessionKey: "" })).toThrow(
      SAKHA_TOOLS_MCP_AGENT_SESSION_KEY_ENV,
    );
  });

  it("reads the managed bridge agent session key from env", () => {
    expect(
      resolveSakhaToolsMcpAgentSessionKey({
        [SAKHA_TOOLS_MCP_AGENT_SESSION_KEY_ENV]: " agent:worker:main ",
      }),
    ).toBe("agent:worker:main");
  });
});
