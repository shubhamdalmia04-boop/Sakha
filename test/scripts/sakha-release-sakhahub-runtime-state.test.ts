// Sakha release SakhaHub runtime-state script tests cover its CLI-only parser.
import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";

const SCRIPT_PATH = "scripts/sakha-release-sakhahub-runtime-state.ts";

function runRuntimeStateScript(args: string[]) {
  return spawnSync(process.execPath, ["--import", "tsx", SCRIPT_PATH, ...args], {
    cwd: process.cwd(),
    encoding: "utf8",
  });
}

describe("scripts/sakha-release-sakhahub-runtime-state.ts", () => {
  it("emits verifier args and proof lines for awaited SakhaHub runs", () => {
    const result = runRuntimeStateScript([
      "--repository",
      "sakha/sakha",
      "--wait-for-sakhahub",
      "true",
      "--force-skip-sakhahub",
      "false",
      "--normal-run-id",
      "123",
      "--bootstrap-run-id",
      "456",
      "--bootstrap-completed",
      "true",
    ]);

    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout)).toEqual({
      verifierArgs: ["--plugin-sakhahub-run", "123", "--plugin-sakhahub-bootstrap-run", "456"],
      proofLines: {
        normal: "- plugin SakhaHub publish: https://github.com/sakha/sakha/actions/runs/123",
        bootstrap: "- plugin SakhaHub bootstrap: https://github.com/sakha/sakha/actions/runs/456",
      },
    });
    expect(result.stderr).toBe("");
  });

  it("rejects invalid boolean flag values before emitting runtime state", () => {
    const result = runRuntimeStateScript([
      "--repository",
      "sakha/sakha",
      "--wait-for-sakhahub",
      "yes",
      "--force-skip-sakhahub",
      "false",
      "--bootstrap-completed",
      "false",
    ]);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("--wait-for-sakhahub must be true or false.");
    expect(result.stdout).toBe("");
  });

  it("requires the workflow repository argument", () => {
    const result = runRuntimeStateScript([
      "--wait-for-sakhahub",
      "true",
      "--force-skip-sakhahub",
      "false",
      "--bootstrap-completed",
      "false",
    ]);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("--repository is required.");
    expect(result.stdout).toBe("");
  });
});
