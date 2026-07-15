// Profile CLI tests cover profile selection, persistence, and command wiring.
import path from "node:path";
import { describe, expect, it } from "vitest";
import { formatCliCommand } from "./command-format.js";
import { applyCliProfileEnv, parseCliProfileArgs } from "./profile.js";

describe("parseCliProfileArgs", () => {
  it("leaves gateway --dev for subcommands", () => {
    const res = parseCliProfileArgs(["node", "sakha", "gateway", "--dev", "--allow-unconfigured"]);
    if (!res.ok) {
      throw new Error(res.error);
    }
    expect(res.profile).toBeNull();
    expect(res.argv).toEqual(["node", "sakha", "gateway", "--dev", "--allow-unconfigured"]);
  });

  it("leaves gateway --dev for subcommands after leading root options", () => {
    const res = parseCliProfileArgs([
      "node",
      "sakha",
      "--no-color",
      "gateway",
      "--dev",
      "--allow-unconfigured",
    ]);
    if (!res.ok) {
      throw new Error(res.error);
    }
    expect(res.profile).toBeNull();
    expect(res.argv).toEqual([
      "node",
      "sakha",
      "--no-color",
      "gateway",
      "--dev",
      "--allow-unconfigured",
    ]);
  });

  it("still accepts global --dev before subcommand", () => {
    const res = parseCliProfileArgs(["node", "sakha", "--dev", "gateway"]);
    if (!res.ok) {
      throw new Error(res.error);
    }
    expect(res.profile).toBe("dev");
    expect(res.argv).toEqual(["node", "sakha", "gateway"]);
  });

  it("parses --profile value and strips it", () => {
    const res = parseCliProfileArgs(["node", "sakha", "--profile", "work", "status"]);
    if (!res.ok) {
      throw new Error(res.error);
    }
    expect(res.profile).toBe("work");
    expect(res.argv).toEqual(["node", "sakha", "status"]);
  });

  it("parses interleaved --profile after the command token", () => {
    const res = parseCliProfileArgs(["node", "sakha", "status", "--profile", "work", "--deep"]);
    if (!res.ok) {
      throw new Error(res.error);
    }
    expect(res.profile).toBe("work");
    expect(res.argv).toEqual(["node", "sakha", "status", "--deep"]);
  });

  it("preserves Matrix QA --profile for the command parser", () => {
    const res = parseCliProfileArgs([
      "node",
      "sakha",
      "qa",
      "matrix",
      "--profile",
      "fast",
      "--fail-fast",
    ]);
    if (!res.ok) {
      throw new Error(res.error);
    }
    expect(res.profile).toBeNull();
    expect(res.argv).toEqual(["node", "sakha", "qa", "matrix", "--profile", "fast", "--fail-fast"]);
  });

  it("preserves Matrix QA --profile after leading root options", () => {
    const res = parseCliProfileArgs([
      "node",
      "sakha",
      "--no-color",
      "qa",
      "matrix",
      "--profile=fast",
    ]);
    if (!res.ok) {
      throw new Error(res.error);
    }
    expect(res.profile).toBeNull();
    expect(res.argv).toEqual(["node", "sakha", "--no-color", "qa", "matrix", "--profile=fast"]);
  });

  it("parses qa run --profile smoke-ci as a root profile", () => {
    const res = parseCliProfileArgs([
      "node",
      "sakha",
      "qa",
      "run",
      "--profile",
      "smoke-ci",
      "--category",
      "agent-runtime-and-provider-execution.agent-turn-execution",
    ]);
    if (!res.ok) {
      throw new Error(res.error);
    }
    expect(res.profile).toBe("smoke-ci");
    expect(res.argv).toEqual([
      "node",
      "sakha",
      "qa",
      "run",
      "--category",
      "agent-runtime-and-provider-execution.agent-turn-execution",
    ]);
  });

  it("parses qa run --profile=release self-check invocations as root profiles", () => {
    const res = parseCliProfileArgs([
      "node",
      "sakha",
      "qa",
      "run",
      "--profile=release",
      "--output",
      "qa-report.md",
    ]);
    if (!res.ok) {
      throw new Error(res.error);
    }
    expect(res.profile).toBe("release");
    expect(res.argv).toEqual(["node", "sakha", "qa", "run", "--output", "qa-report.md"]);
  });

  it("preserves qa run --qa-profile for the command parser", () => {
    const res = parseCliProfileArgs([
      "node",
      "sakha",
      "qa",
      "run",
      "--qa-profile",
      "smoke-ci",
      "--surface",
      "agent-runtime-and-provider-execution",
    ]);
    if (!res.ok) {
      throw new Error(res.error);
    }
    expect(res.profile).toBeNull();
    expect(res.argv).toEqual([
      "node",
      "sakha",
      "qa",
      "run",
      "--qa-profile",
      "smoke-ci",
      "--surface",
      "agent-runtime-and-provider-execution",
    ]);
  });

  it("parses arbitrary qa run --profile values as root profiles", () => {
    const res = parseCliProfileArgs([
      "node",
      "sakha",
      "qa",
      "run",
      "--profile",
      "work",
      "--output",
      "qa-report.md",
    ]);
    if (!res.ok) {
      throw new Error(res.error);
    }
    expect(res.profile).toBe("work");
    expect(res.argv).toEqual(["node", "sakha", "qa", "run", "--output", "qa-report.md"]);
  });

  it("parses arbitrary qa run --profile= values as root profiles", () => {
    const res = parseCliProfileArgs([
      "node",
      "sakha",
      "qa",
      "run",
      "--profile=work",
      "--output",
      "qa-report.md",
    ]);
    if (!res.ok) {
      throw new Error(res.error);
    }
    expect(res.profile).toBe("work");
    expect(res.argv).toEqual(["node", "sakha", "qa", "run", "--output", "qa-report.md"]);
  });

  it("still parses root --profile before qa run", () => {
    const res = parseCliProfileArgs([
      "node",
      "sakha",
      "--profile",
      "work",
      "qa",
      "run",
      "--qa-profile",
      "smoke-ci",
    ]);
    if (!res.ok) {
      throw new Error(res.error);
    }
    expect(res.profile).toBe("work");
    expect(res.argv).toEqual(["node", "sakha", "qa", "run", "--qa-profile", "smoke-ci"]);
  });

  it("still parses root --profile before Matrix QA", () => {
    const res = parseCliProfileArgs([
      "node",
      "sakha",
      "--profile",
      "work",
      "qa",
      "matrix",
      "--fail-fast",
    ]);
    if (!res.ok) {
      throw new Error(res.error);
    }
    expect(res.profile).toBe("work");
    expect(res.argv).toEqual(["node", "sakha", "qa", "matrix", "--fail-fast"]);
  });

  it("parses interleaved --dev after the command token", () => {
    const res = parseCliProfileArgs(["node", "sakha", "status", "--dev"]);
    if (!res.ok) {
      throw new Error(res.error);
    }
    expect(res.profile).toBe("dev");
    expect(res.argv).toEqual(["node", "sakha", "status"]);
  });

  it("rejects missing profile value", () => {
    const res = parseCliProfileArgs(["node", "sakha", "--profile"]);
    expect(res.ok).toBe(false);
  });

  it.each([
    ["--dev first", ["node", "sakha", "--dev", "--profile", "work", "status"]],
    ["--profile first", ["node", "sakha", "--profile", "work", "--dev", "status"]],
    ["interleaved after command", ["node", "sakha", "status", "--profile", "work", "--dev"]],
  ])("rejects combining --dev with --profile (%s)", (_name, argv) => {
    const res = parseCliProfileArgs(argv);
    expect(res.ok).toBe(false);
  });
});

describe("applyCliProfileEnv", () => {
  it("fills env defaults for dev profile", () => {
    const env: Record<string, string | undefined> = {};
    applyCliProfileEnv({
      profile: "dev",
      env,
      homedir: () => "/home/peter",
    });
    const expectedStateDir = path.join(path.resolve("/home/peter"), ".sakha-dev");
    expect(env.SAKHA_PROFILE).toBe("dev");
    expect(env.SAKHA_STATE_DIR).toBe(expectedStateDir);
    expect(env.SAKHA_CONFIG_PATH).toBe(path.join(expectedStateDir, "sakha.json"));
    expect(env.SAKHA_GATEWAY_PORT).toBe("19001");
  });

  it("does not override explicit env values", () => {
    const env: Record<string, string | undefined> = {
      SAKHA_PROFILE: "prod",
      SAKHA_STATE_DIR: "/custom",
      SAKHA_GATEWAY_PORT: "19099",
    };
    applyCliProfileEnv({
      profile: "dev",
      env,
      homedir: () => "/home/peter",
    });
    expect(env.SAKHA_PROFILE).toBe("dev");
    expect(env.SAKHA_STATE_DIR).toBe("/custom");
    expect(env.SAKHA_GATEWAY_PORT).toBe("19099");
    expect(env.SAKHA_CONFIG_PATH).toBe(path.join("/custom", "sakha.json"));
  });

  it("uses SAKHA_HOME when deriving profile state dir", () => {
    const env: Record<string, string | undefined> = {
      SAKHA_HOME: "/srv/sakha-home",
      HOME: "/home/other",
    };
    applyCliProfileEnv({
      profile: "work",
      env,
      homedir: () => "/home/fallback",
    });

    const resolvedHome = path.resolve("/srv/sakha-home");
    expect(env.SAKHA_STATE_DIR).toBe(path.join(resolvedHome, ".sakha-work"));
    expect(env.SAKHA_CONFIG_PATH).toBe(path.join(resolvedHome, ".sakha-work", "sakha.json"));
  });
});

describe("formatCliCommand", () => {
  it.each([
    {
      name: "no profile is set",
      cmd: "sakha doctor --fix",
      env: {},
      expected: "sakha doctor --fix",
    },
    {
      name: "profile is default",
      cmd: "sakha doctor --fix",
      env: { SAKHA_PROFILE: "default" },
      expected: "sakha doctor --fix",
    },
    {
      name: "profile is Default (case-insensitive)",
      cmd: "sakha doctor --fix",
      env: { SAKHA_PROFILE: "Default" },
      expected: "sakha doctor --fix",
    },
    {
      name: "profile is invalid",
      cmd: "sakha doctor --fix",
      env: { SAKHA_PROFILE: "bad profile" },
      expected: "sakha doctor --fix",
    },
    {
      name: "--profile is already present",
      cmd: "sakha --profile work doctor --fix",
      env: { SAKHA_PROFILE: "work" },
      expected: "sakha --profile work doctor --fix",
    },
    {
      name: "--dev is already present",
      cmd: "sakha --dev doctor",
      env: { SAKHA_PROFILE: "dev" },
      expected: "sakha --dev doctor",
    },
  ])("returns command unchanged when $name", ({ cmd, env, expected }) => {
    expect(formatCliCommand(cmd, env)).toBe(expected);
  });

  it("inserts --profile flag when profile is set", () => {
    expect(formatCliCommand("sakha doctor --fix", { SAKHA_PROFILE: "work" })).toBe(
      "sakha --profile work doctor --fix",
    );
  });

  it("trims whitespace from profile", () => {
    expect(formatCliCommand("sakha doctor --fix", { SAKHA_PROFILE: "  jbsakha  " })).toBe(
      "sakha --profile jbsakha doctor --fix",
    );
  });

  it("handles command with no args after sakha", () => {
    expect(formatCliCommand("sakha", { SAKHA_PROFILE: "test" })).toBe("sakha --profile test");
  });

  it("handles pnpm wrapper", () => {
    expect(formatCliCommand("pnpm sakha doctor", { SAKHA_PROFILE: "work" })).toBe(
      "pnpm sakha --profile work doctor",
    );
  });

  it("inserts --container when a container hint is set", () => {
    expect(formatCliCommand("sakha gateway status --deep", { SAKHA_CONTAINER_HINT: "demo" })).toBe(
      "sakha --container demo gateway status --deep",
    );
  });

  it("ignores unsafe container hints", () => {
    expect(
      formatCliCommand("sakha gateway status --deep", {
        SAKHA_CONTAINER_HINT: "demo; rm -rf /",
      }),
    ).toBe("sakha gateway status --deep");
  });

  it("preserves both --container and --profile hints", () => {
    expect(
      formatCliCommand("sakha doctor", {
        SAKHA_CONTAINER_HINT: "demo",
        SAKHA_PROFILE: "work",
      }),
    ).toBe("sakha --container demo doctor");
  });

  it("does not prepend --container for update commands", () => {
    expect(formatCliCommand("sakha update", { SAKHA_CONTAINER_HINT: "demo" })).toBe("sakha update");
    expect(
      formatCliCommand("pnpm sakha update --channel beta", { SAKHA_CONTAINER_HINT: "demo" }),
    ).toBe("pnpm sakha update --channel beta");
  });
});
