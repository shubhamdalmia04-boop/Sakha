// Run main tests cover CLI main entrypoint behavior and process error handling.
import { describe, expect, it } from "vitest";
import type { PluginManifestCommandAliasRegistry } from "../plugins/manifest-command-aliases.js";
import { resolveGatewayRunPreBootstrapOptions } from "./gateway-run-argv.js";
import {
  resolvePrecomputedSubcommandHelpFastPath,
  rewriteUpdateFlagArgv,
  resolveMissingPluginCommandMessage,
  shouldEnsureCliPath,
  shouldStartCrestodianForBareRoot,
  shouldStartCrestodianForModernOnboard,
  shouldStartProxyForCli,
  shouldUseBrowserHelpFastPath,
  shouldUseNodesHelpFastPath,
  shouldUseRootHelpFastPath,
  shouldUseSecretsHelpFastPath,
  shouldUseSetupOnboardConfigureHelpFastPath,
} from "./run-main-policy.js";
import { isGatewayRunFastPathArgv } from "./run-main.js";

const memoryWikiCommandAliasRegistry: PluginManifestCommandAliasRegistry = {
  plugins: [
    {
      id: "memory-wiki",
      enabledByDefault: true,
      commandAliases: [{ name: "wiki" }],
    },
  ],
};

const memoryCoreCommandAliasRegistry: PluginManifestCommandAliasRegistry = {
  plugins: [
    {
      id: "memory-core",
      commandAliases: [{ name: "dreaming", kind: "runtime-slash", cliCommand: "memory" }],
    },
  ],
};

const losslessSakhaToolRegistry: PluginManifestCommandAliasRegistry = {
  plugins: [
    {
      id: "lossless-sakha",
      contracts: { tools: ["lcm_recent", "lcm_search"] },
    },
  ],
};

const browserCommandAliasRegistry: PluginManifestCommandAliasRegistry = {
  plugins: [
    {
      id: "browser",
      enabledByDefault: true,
      commandAliases: [{ name: "browser" }],
    },
  ],
};

describe("isGatewayRunFastPathArgv", () => {
  it("matches only plain gateway foreground starts without root options or help", () => {
    expect(isGatewayRunFastPathArgv(["node", "sakha", "gateway"])).toBe(true);
    expect(isGatewayRunFastPathArgv(["node", "sakha", "gateway", "--force"])).toBe(true);
    expect(isGatewayRunFastPathArgv(["node", "sakha", "gateway", "--port", "18789"])).toBe(true);
    expect(isGatewayRunFastPathArgv(["node", "sakha", "gateway", "--auth=none"])).toBe(true);
    expect(
      isGatewayRunFastPathArgv(["node", "sakha", "--no-color", "gateway", "--bind", "loopback"]),
    ).toBe(true);
    expect(isGatewayRunFastPathArgv(["node", "sakha", "gateway", "run"])).toBe(true);
    expect(
      isGatewayRunFastPathArgv(["node", "sakha", "gateway", "run", "--raw-stream-path", "x"]),
    ).toBe(true);
    expect(isGatewayRunFastPathArgv(["node", "sakha", "gateway", "call", "health"])).toBe(false);
    expect(isGatewayRunFastPathArgv(["node", "sakha", "gateway", "--help"])).toBe(false);
    expect(isGatewayRunFastPathArgv(["node", "sakha", "gateway", "--port"])).toBe(false);
    expect(isGatewayRunFastPathArgv(["node", "sakha", "gateway", "--unknown"])).toBe(false);
  });
});

describe("resolveGatewayRunPreBootstrapOptions", () => {
  it("resolves destructive gateway flags across fast and full Commander paths", () => {
    expect(
      resolveGatewayRunPreBootstrapOptions(["node", "sakha", "gateway", "run", "--force"]),
    ).toEqual({ force: true, reset: false });
    expect(
      resolveGatewayRunPreBootstrapOptions([
        "node",
        "sakha",
        "--log-level",
        "debug",
        "gateway",
        "run",
        "--force",
        "--reset",
      ]),
    ).toEqual({ force: true, reset: true });
  });

  it("does not treat malformed required option values as destructive flags", () => {
    expect(
      resolveGatewayRunPreBootstrapOptions(["node", "sakha", "gateway", "--token", "--force"]),
    ).toEqual({ force: false, reset: false });
  });
});

describe("rewriteUpdateFlagArgv", () => {
  it("leaves argv unchanged when --update is absent", () => {
    const argv = ["node", "entry.js", "status"];
    expect(rewriteUpdateFlagArgv(argv)).toBe(argv);
  });

  it("rewrites --update into the update command", () => {
    expect(rewriteUpdateFlagArgv(["node", "entry.js", "--update"])).toEqual([
      "node",
      "entry.js",
      "update",
    ]);
  });

  it("preserves global flags that appear before --update", () => {
    expect(rewriteUpdateFlagArgv(["node", "entry.js", "--profile", "p", "--update"])).toEqual([
      "node",
      "entry.js",
      "--profile",
      "p",
      "update",
    ]);
  });

  it("keeps update options after the rewritten command", () => {
    expect(rewriteUpdateFlagArgv(["node", "entry.js", "--update", "--json"])).toEqual([
      "node",
      "entry.js",
      "update",
      "--json",
    ]);
  });
});

describe("shouldEnsureCliPath", () => {
  it("skips path bootstrap for help/version invocations", () => {
    expect(shouldEnsureCliPath(["node", "sakha", "--help"])).toBe(false);
    expect(shouldEnsureCliPath(["node", "sakha", "-V"])).toBe(false);
    expect(shouldEnsureCliPath(["node", "sakha", "-v"])).toBe(false);
  });

  it("skips path bootstrap for read-only fast paths", () => {
    expect(shouldEnsureCliPath(["node", "sakha"])).toBe(false);
    expect(shouldEnsureCliPath(["node", "sakha", "--profile", "work"])).toBe(false);
    expect(shouldEnsureCliPath(["node", "sakha", "approvals"])).toBe(false);
    expect(shouldEnsureCliPath(["node", "sakha", "channels"])).toBe(false);
    expect(shouldEnsureCliPath(["node", "sakha", "cron"])).toBe(false);
    expect(shouldEnsureCliPath(["node", "sakha", "devices"])).toBe(false);
    expect(shouldEnsureCliPath(["node", "sakha", "plugins"])).toBe(false);
    expect(shouldEnsureCliPath(["node", "sakha", "mcp"])).toBe(false);
    expect(shouldEnsureCliPath(["node", "sakha", "status"])).toBe(false);
    expect(shouldEnsureCliPath(["node", "sakha", "--log-level", "debug", "status"])).toBe(false);
    expect(shouldEnsureCliPath(["node", "sakha", "sessions", "--json"])).toBe(false);
    expect(shouldEnsureCliPath(["node", "sakha", "config", "get", "update"])).toBe(false);
    expect(shouldEnsureCliPath(["node", "sakha", "models", "status", "--json"])).toBe(false);
    expect(shouldEnsureCliPath(["node", "sakha", "tools", "effective"])).toBe(false);
  });

  it("keeps path bootstrap for mutating or unknown commands", () => {
    expect(shouldEnsureCliPath(["node", "sakha", "message", "send"])).toBe(true);
    expect(shouldEnsureCliPath(["node", "sakha", "voicecall", "status"])).toBe(true);
    expect(shouldEnsureCliPath(["node", "sakha", "acp", "-v"])).toBe(true);
  });
});

describe("shouldStartCrestodianForBareRoot", () => {
  it("starts Crestodian for bare root invocations", () => {
    expect(shouldStartCrestodianForBareRoot(["node", "sakha"])).toBe(true);
    expect(shouldStartCrestodianForBareRoot(["node", "sakha", "--profile", "work"])).toBe(true);
    expect(shouldStartCrestodianForBareRoot(["node", "sakha", "--dev"])).toBe(true);
  });

  it("does not start Crestodian for help, version, or commands", () => {
    expect(shouldStartCrestodianForBareRoot(["node", "sakha", "--help"])).toBe(false);
    expect(shouldStartCrestodianForBareRoot(["node", "sakha", "-V"])).toBe(false);
    expect(shouldStartCrestodianForBareRoot(["node", "sakha", "status"])).toBe(false);
  });
});

describe("shouldStartCrestodianForModernOnboard", () => {
  it("starts Crestodian before heavy command registration for modern onboard", () => {
    expect(
      shouldStartCrestodianForModernOnboard([
        "node",
        "sakha",
        "onboard",
        "--modern",
        "--non-interactive",
        "--json",
      ]),
    ).toBe(true);
  });

  it("keeps classic onboard and help on the normal command path", () => {
    expect(shouldStartCrestodianForModernOnboard(["node", "sakha", "onboard"])).toBe(false);
    expect(
      shouldStartCrestodianForModernOnboard(["node", "sakha", "onboard", "--modern", "--help"]),
    ).toBe(false);
  });
});

describe("shouldStartProxyForCli", () => {
  it("starts managed proxy routing for the --update shorthand", () => {
    expect(shouldStartProxyForCli(["node", "sakha", "--update"])).toBe(true);
    expect(shouldStartProxyForCli(["node", "sakha", "--profile", "p", "--update"])).toBe(true);
  });

  it("skips managed proxy routing for bare parent default help", () => {
    expect(shouldStartProxyForCli(["node", "sakha", "plugins"])).toBe(false);
    expect(shouldStartProxyForCli(["node", "sakha", "channels"])).toBe(false);
    expect(shouldStartProxyForCli(["node", "sakha", "cron"])).toBe(false);
    expect(shouldStartProxyForCli(["node", "sakha", "devices"])).toBe(false);
    expect(shouldStartProxyForCli(["node", "sakha", "mcp"])).toBe(false);
  });
});

describe("shouldUseRootHelpFastPath", () => {
  it("uses the fast path for root help only", () => {
    expect(shouldUseRootHelpFastPath(["node", "sakha", "--help"])).toBe(true);
    expect(shouldUseRootHelpFastPath(["node", "sakha", "--profile", "work", "-h"])).toBe(true);
    expect(shouldUseRootHelpFastPath(["node", "sakha", "help", "--help"])).toBe(true);
    expect(shouldUseRootHelpFastPath(["node", "sakha", "tools", "--help"])).toBe(true);
    expect(shouldUseRootHelpFastPath(["node", "sakha", "status", "--help"])).toBe(false);
    expect(shouldUseRootHelpFastPath(["node", "sakha", "--help", "status"])).toBe(false);
    expect(shouldUseRootHelpFastPath(["node", "sakha", "help", "gateway"])).toBe(false);
  });
});

describe("shouldUseBrowserHelpFastPath", () => {
  it("uses the fast path for browser command help only", () => {
    expect(shouldUseBrowserHelpFastPath(["node", "sakha", "browser", "--help"])).toBe(true);
    expect(shouldUseBrowserHelpFastPath(["node", "sakha", "browser", "-h"])).toBe(true);
    expect(
      shouldUseBrowserHelpFastPath(["node", "sakha", "--profile", "work", "browser", "-h"]),
    ).toBe(true);
    expect(shouldUseBrowserHelpFastPath(["node", "sakha", "browser", "status", "--help"])).toBe(
      false,
    );
    expect(shouldUseBrowserHelpFastPath(["node", "sakha", "browser", "--version"])).toBe(false);
    expect(shouldUseBrowserHelpFastPath(["node", "sakha", "status", "--help"])).toBe(false);
    expect(shouldUseBrowserHelpFastPath(["node", "sakha", "browser", "--version"])).toBe(false);
  });
});

describe("parent command help fast paths", () => {
  it("use fast paths for secrets and nodes parent help only", () => {
    expect(shouldUseSecretsHelpFastPath(["node", "sakha", "secrets", "--help"])).toBe(true);
    expect(shouldUseSecretsHelpFastPath(["node", "sakha", "secrets", "-h"])).toBe(true);
    expect(shouldUseSecretsHelpFastPath(["node", "sakha", "secrets", "--version"])).toBe(false);
    expect(shouldUseSecretsHelpFastPath(["node", "sakha", "secrets", "audit", "--help"])).toBe(
      false,
    );

    expect(shouldUseNodesHelpFastPath(["node", "sakha", "nodes", "--help"])).toBe(true);
    expect(shouldUseNodesHelpFastPath(["node", "sakha", "nodes", "-h"])).toBe(true);
    expect(shouldUseNodesHelpFastPath(["node", "sakha", "nodes", "--version"])).toBe(false);
    expect(shouldUseNodesHelpFastPath(["node", "sakha", "nodes", "invoke", "--help"])).toBe(false);
  });
});

describe("shouldUseSetupOnboardConfigureHelpFastPath", () => {
  it("uses the fast path only for setup, onboard, and configure help", () => {
    expect(shouldUseSetupOnboardConfigureHelpFastPath(["node", "sakha", "setup", "--help"])).toBe(
      true,
    );
    expect(shouldUseSetupOnboardConfigureHelpFastPath(["node", "sakha", "onboard", "-h"])).toBe(
      true,
    );
    expect(
      shouldUseSetupOnboardConfigureHelpFastPath([
        "node",
        "sakha",
        "--profile",
        "work",
        "configure",
        "-h",
      ]),
    ).toBe(true);
    expect(
      shouldUseSetupOnboardConfigureHelpFastPath(["node", "sakha", "onboard", "status", "--help"]),
    ).toBe(false);
    expect(shouldUseSetupOnboardConfigureHelpFastPath(["node", "sakha", "status", "--help"])).toBe(
      false,
    );
  });
});

describe("resolvePrecomputedSubcommandHelpFastPath", () => {
  it("uses the fast path only for allowlisted parent command help", () => {
    expect(resolvePrecomputedSubcommandHelpFastPath(["node", "sakha", "doctor", "--help"])).toBe(
      "doctor",
    );
    expect(resolvePrecomputedSubcommandHelpFastPath(["node", "sakha", "gateway", "-h"])).toBe(
      "gateway",
    );
    expect(
      resolvePrecomputedSubcommandHelpFastPath([
        "node",
        "sakha",
        "--profile",
        "work",
        "--no-color",
        "models",
        "-h",
      ]),
    ).toBe("models");
    expect(resolvePrecomputedSubcommandHelpFastPath(["node", "sakha", "plugins", "--help"])).toBe(
      "plugins",
    );
    expect(resolvePrecomputedSubcommandHelpFastPath(["node", "sakha", "sessions", "--help"])).toBe(
      "sessions",
    );
    expect(resolvePrecomputedSubcommandHelpFastPath(["node", "sakha", "tasks", "-h"])).toBe(
      "tasks",
    );
    expect(
      resolvePrecomputedSubcommandHelpFastPath(["node", "sakha", "doctor", "--version"]),
    ).toBeNull();
    expect(resolvePrecomputedSubcommandHelpFastPath(["node", "sakha", "gateway", "-V"])).toBeNull();
    expect(
      resolvePrecomputedSubcommandHelpFastPath(["node", "sakha", "doctor", "--help", "--version"]),
    ).toBeNull();
    expect(
      resolvePrecomputedSubcommandHelpFastPath(["node", "sakha", "doctor", "--version", "-h"]),
    ).toBeNull();
    expect(
      resolvePrecomputedSubcommandHelpFastPath(["node", "sakha", "--bogus", "doctor", "--help"]),
    ).toBeNull();
    expect(
      resolvePrecomputedSubcommandHelpFastPath(["node", "sakha", "doctor", "--help", "--bogus"]),
    ).toBeNull();
    expect(
      resolvePrecomputedSubcommandHelpFastPath(["node", "sakha", "doctor", "--help", "extra"]),
    ).toBeNull();
    expect(
      resolvePrecomputedSubcommandHelpFastPath(["node", "sakha", "gateway", "status", "--help"]),
    ).toBeNull();
    expect(
      resolvePrecomputedSubcommandHelpFastPath(["node", "sakha", "status", "--help"]),
    ).toBeNull();
    expect(
      resolvePrecomputedSubcommandHelpFastPath(["node", "sakha", "doctor", "--help"], {
        SAKHA_DISABLE_CLI_STARTUP_HELP_FAST_PATH: "1",
      }),
    ).toBeNull();
  });
});

describe("resolveMissingPluginCommandMessage", () => {
  it("explains plugins.allow misses for a bundled plugin command", () => {
    expect(
      resolveMissingPluginCommandMessage(
        "browser",
        {
          plugins: {
            allow: ["quietchat"],
          },
        },
        { registry: browserCommandAliasRegistry },
      ),
    ).toContain('`plugins.allow` excludes "browser"');
  });

  it("explains explicit bundled plugin disablement", () => {
    expect(
      resolveMissingPluginCommandMessage("browser", {
        plugins: {
          entries: {
            browser: {
              enabled: false,
            },
          },
        },
      }),
    ).toContain("plugins.entries.browser.enabled=false");
  });

  it("returns null when the bundled plugin command is already allowed", () => {
    expect(
      resolveMissingPluginCommandMessage("browser", {
        plugins: {
          allow: ["browser"],
        },
      }),
    ).toBeNull();
  });

  it("does not classify reserved non-plugin command roots as plugin allowlist misses", () => {
    for (const root of ["auth", "tool"]) {
      const message = resolveMissingPluginCommandMessage(root, {
        plugins: {
          allow: ["browser"],
        },
      });
      expect(message).toBeNull();
    }
  });

  it("explains that dreaming is a runtime slash command, not a CLI command", () => {
    const message = resolveMissingPluginCommandMessage(
      "dreaming",
      {},
      {
        registry: memoryCoreCommandAliasRegistry,
      },
    );
    expect(message).toContain("runtime slash command");
    expect(message).toContain("/dreaming");
    expect(message).toContain("memory-core");
    expect(message).toContain("sakha memory");
  });

  it("returns the runtime command message even when plugins.allow is set", () => {
    const message = resolveMissingPluginCommandMessage(
      "dreaming",
      {
        plugins: {
          allow: ["memory-core"],
        },
      },
      {
        registry: memoryCoreCommandAliasRegistry,
      },
    );
    expect(message).toContain("runtime slash command");
    expect(message).not.toContain("plugins.allow");
  });

  it("points command names in plugins.allow at their parent plugin", () => {
    const message = resolveMissingPluginCommandMessage(
      "dreaming",
      {
        plugins: {
          allow: ["dreaming"],
        },
      },
      {
        registry: memoryCoreCommandAliasRegistry,
      },
    );
    expect(message).toContain('"dreaming" is not a plugin');
    expect(message).toContain('"memory-core"');
    expect(message).toContain("plugins.allow");
  });

  it("explains disabled-by-default parent plugins for CLI command aliases", () => {
    const message = resolveMissingPluginCommandMessage(
      "voicecall",
      {},
      {
        registry: {
          plugins: [
            {
              id: "voice-call",
              commandAliases: [{ name: "voicecall" }],
            },
          ],
        },
      },
    );

    expect(message).toContain('"voice-call" plugin');
    expect(message).toContain("disabled by default");
    expect(message).toContain("sakha plugins enable voice-call");
  });

  it("returns null for CLI command aliases when disabled-by-default parent plugins are enabled", () => {
    const message = resolveMissingPluginCommandMessage(
      "voicecall",
      {
        plugins: {
          entries: {
            "voice-call": {
              enabled: true,
            },
          },
        },
      },
      {
        registry: {
          plugins: [
            {
              id: "voice-call",
              commandAliases: [{ name: "voicecall" }],
            },
          ],
        },
      },
    );

    expect(message).toBeNull();
  });

  it("explains parent plugin disablement for runtime command aliases", () => {
    const message = resolveMissingPluginCommandMessage(
      "dreaming",
      {
        plugins: {
          entries: {
            "memory-core": {
              enabled: false,
            },
          },
        },
      },
      {
        registry: memoryCoreCommandAliasRegistry,
      },
    );
    expect(message).toContain("plugins.entries.memory-core.enabled=false");
    expect(message).not.toContain("runtime slash command");
  });

  it("allows CLI commands when their parent plugin is in plugins.allow", () => {
    const message = resolveMissingPluginCommandMessage(
      "wiki",
      {
        plugins: {
          allow: ["memory-wiki"],
        },
      },
      { registry: memoryWikiCommandAliasRegistry },
    );
    expect(message).toBeNull();
  });

  it("blocks CLI commands when parent plugin is NOT in plugins.allow", () => {
    const message = resolveMissingPluginCommandMessage(
      "wiki",
      {
        plugins: {
          allow: ["quietchat"],
        },
      },
      { registry: memoryWikiCommandAliasRegistry },
    );
    expect(message).toContain('"memory-wiki"');
    expect(message).toContain("plugins.allow");
  });

  it("identifies an agent tool name and points the user at model tool-use", () => {
    const message = resolveMissingPluginCommandMessage(
      "lcm_recent",
      {
        plugins: {
          allow: ["lossless-sakha"],
        },
      },
      { registry: losslessSakhaToolRegistry },
    );
    if (message === null) {
      throw new Error("expected missing plugin command message");
    }
    expect(message).toContain('"lcm_recent"');
    expect(message).toContain('"lossless-sakha"');
    expect(message).toContain("agent tool");
    expect(message).not.toContain("plugins.allow");
  });

  it("matches agent tool names case-insensitively", () => {
    const message = resolveMissingPluginCommandMessage("LCM_Recent", undefined, {
      registry: losslessSakhaToolRegistry,
    });
    if (message === null) {
      throw new Error("expected missing plugin command message");
    }
    expect(message).toContain("agent tool");
    expect(message).toContain('"lossless-sakha"');
  });

  it("returns null for unknown names excluded by plugins.allow", () => {
    const message = resolveMissingPluginCommandMessage(
      "totally-unknown",
      {
        plugins: {
          allow: ["quietchat"],
        },
      },
      { registry: losslessSakhaToolRegistry },
    );
    expect(message).toBeNull();
  });

  it("points metadata-only CLI roots in plugins.allow at their parent plugin", () => {
    const message = resolveMissingPluginCommandMessage(
      "qa",
      {
        plugins: {
          allow: ["browser"],
        },
      },
      {
        resolveCliCommandSurfaceOwner: () => "qa-lab",
      },
    );
    expect(message).toContain('"qa" is not a plugin');
    expect(message).toContain('"qa-lab"');
    expect(message).toContain('Add "qa-lab" to `plugins.allow` instead of "qa"');
  });

  it("does not attribute a tool to an owning plugin excluded by plugins.allow", () => {
    // The owning plugin is denied via plugins.allow, so the manifest-declared
    // tool is not available through the owning plugin. Tool names are not CLI
    // command surfaces, so do not suggest adding the tool name to plugins.allow.
    const message = resolveMissingPluginCommandMessage(
      "lcm_recent",
      {
        plugins: {
          allow: ["quietchat"],
        },
      },
      { registry: losslessSakhaToolRegistry },
    );
    expect(message).toBeNull();
  });

  it("does not attribute a tool to an owning plugin disabled via plugins.entries", () => {
    const message = resolveMissingPluginCommandMessage(
      "lcm_recent",
      {
        plugins: {
          entries: {
            "lossless-sakha": { enabled: false },
          },
        },
      },
      { registry: losslessSakhaToolRegistry },
    );
    // entries.<id>.enabled = false on the OWNING plugin invalidates the
    // plugin-tool attribution. With no allow filter on the bare name the
    // diagnostic returns null (no actionable message); callers handle that
    // as "not a recognised plugin command".
    expect(message).toBeNull();
  });

  it("uses softer 'may be provided by' wording for manifest-only availability", () => {
    // Some runtime gates (per-account enabled, per-tool toggles in the Feishu
    // family etc.) cannot be expressed as manifest configSignals, so the
    // runtime resolver reports availability: "manifest-only" when ownership is
    // only manifest-provable. The diagnostic must avoid asserting "registered
    // by" in that case.
    const manifestOnlyOwner = {
      toolName: "feishu_chat",
      pluginId: "feishu",
      availability: "manifest-only" as const,
    };
    const message = resolveMissingPluginCommandMessage("feishu_chat", undefined, {
      resolveToolOwner: () => manifestOnlyOwner,
    });
    if (message === null) {
      throw new Error("expected missing plugin command message");
    }
    expect(message).toContain("may be provided by");
    expect(message).toContain('"feishu"');
    expect(message).not.toContain("registered by");
  });
});
