// Workspace default tests cover environment-variable precedence for the
// built-in agent workspace location.
import path from "node:path";
import { describe, expect, it } from "vitest";
import { withEnv } from "../test-utils/env.js";
import { resolveDefaultAgentWorkspaceDir } from "./workspace.js";

describe("DEFAULT_AGENT_WORKSPACE_DIR", () => {
  it("uses SAKHA_HOME when resolving the default workspace dir", () => {
    const home = path.join(path.sep, "srv", "sakha-home");

    const resolved = withEnv(
      {
        SAKHA_WORKSPACE_DIR: undefined,
        SAKHA_PROFILE: undefined,
        SAKHA_HOME: home,
        HOME: path.join(path.sep, "home", "other"),
      },
      () => resolveDefaultAgentWorkspaceDir(),
    );

    expect(resolved).toBe(path.join(path.resolve(home), ".sakha", "workspace"));
  });

  it("uses SAKHA_WORKSPACE_DIR before SAKHA_HOME", () => {
    const workspaceDir = path.join(path.sep, "srv", "sakha-workspace");

    const resolved = withEnv(
      {
        SAKHA_WORKSPACE_DIR: workspaceDir,
        SAKHA_HOME: path.join(path.sep, "srv", "sakha-home"),
      },
      () => resolveDefaultAgentWorkspaceDir(),
    );

    expect(resolved).toBe(path.resolve(workspaceDir));
  });
});
