// Tests Sakha execution environment construction.
import { describe, expect, it } from "vitest";
import { deleteTestEnvValue, setTestEnvValue } from "../test-utils/env.js";
import {
  ensureSakhaExecMarkerOnProcess,
  markSakhaExecEnv,
  SAKHA_CLI_ENV_VALUE,
  SAKHA_CLI_ENV_VAR,
} from "./sakha-exec-env.js";

describe("markSakhaExecEnv", () => {
  it("returns a cloned env object with the exec marker set", () => {
    const env = { PATH: "/usr/bin", SAKHA_CLI: "0" };
    const marked = markSakhaExecEnv(env);

    expect(marked).toEqual({
      PATH: "/usr/bin",
      SAKHA_CLI: SAKHA_CLI_ENV_VALUE,
    });
    expect(marked).not.toBe(env);
    expect(env.SAKHA_CLI).toBe("0");
  });
});

describe("ensureSakhaExecMarkerOnProcess", () => {
  it.each([
    {
      name: "mutates and returns the provided process env",
      env: { PATH: "/usr/bin" } as NodeJS.ProcessEnv,
    },
    {
      name: "overwrites an existing marker on the provided process env",
      env: { PATH: "/usr/bin", [SAKHA_CLI_ENV_VAR]: "0" } as NodeJS.ProcessEnv,
    },
  ])("$name", ({ env }) => {
    expect(ensureSakhaExecMarkerOnProcess(env)).toBe(env);
    expect(env[SAKHA_CLI_ENV_VAR]).toBe(SAKHA_CLI_ENV_VALUE);
  });

  it("defaults to mutating process.env when no env object is provided", () => {
    const previous = process.env[SAKHA_CLI_ENV_VAR];
    deleteTestEnvValue(SAKHA_CLI_ENV_VAR);

    try {
      expect(ensureSakhaExecMarkerOnProcess()).toBe(process.env);
      expect(process.env[SAKHA_CLI_ENV_VAR]).toBe(SAKHA_CLI_ENV_VALUE);
    } finally {
      if (previous === undefined) {
        deleteTestEnvValue(SAKHA_CLI_ENV_VAR);
      } else {
        setTestEnvValue(SAKHA_CLI_ENV_VAR, previous);
      }
    }
  });
});
