// Plugin update selection tests cover CLI plugin update target selection.
import { describe, expect, it } from "vitest";
import type { PluginInstallRecord } from "../config/types.plugins.js";
import { resolvePluginUpdateSelection } from "./plugins-update-selection.js";

function createNpmInstall(params: {
  spec: string;
  installPath?: string;
  resolvedName?: string;
}): PluginInstallRecord {
  return {
    source: "npm",
    spec: params.spec,
    installPath: params.installPath ?? "/tmp/plugin",
    ...(params.resolvedName ? { resolvedName: params.resolvedName } : {}),
  };
}

describe("resolvePluginUpdateSelection", () => {
  it("maps an explicit unscoped npm dist-tag update to the tracked plugin id", () => {
    expect(
      resolvePluginUpdateSelection({
        installs: {
          "sakha-codex-app-server": createNpmInstall({
            spec: "sakha-codex-app-server",
            installPath: "/tmp/sakha-codex-app-server",
            resolvedName: "sakha-codex-app-server",
          }),
        },
        rawId: "sakha-codex-app-server@beta",
      }),
    ).toEqual({
      pluginIds: ["sakha-codex-app-server"],
      specOverrides: {
        "sakha-codex-app-server": "sakha-codex-app-server@beta",
      },
    });
  });

  it("maps an explicit scoped npm dist-tag update to the tracked plugin id", () => {
    expect(
      resolvePluginUpdateSelection({
        installs: {
          "voice-call": createNpmInstall({
            spec: "@sakha/voice-call",
            installPath: "/tmp/voice-call",
            resolvedName: "@sakha/voice-call",
          }),
        },
        rawId: "@sakha/voice-call@beta",
      }),
    ).toEqual({
      pluginIds: ["voice-call"],
      specOverrides: {
        "voice-call": "@sakha/voice-call@beta",
      },
    });
  });

  it("maps an explicit npm version update to the tracked plugin id", () => {
    expect(
      resolvePluginUpdateSelection({
        installs: {
          "sakha-codex-app-server": createNpmInstall({
            spec: "sakha-codex-app-server",
            installPath: "/tmp/sakha-codex-app-server",
            resolvedName: "sakha-codex-app-server",
          }),
        },
        rawId: "sakha-codex-app-server@0.2.0-beta.4",
      }),
    ).toEqual({
      pluginIds: ["sakha-codex-app-server"],
      specOverrides: {
        "sakha-codex-app-server": "sakha-codex-app-server@0.2.0-beta.4",
      },
    });
  });

  it("keeps recorded npm tags when update is invoked by plugin id", () => {
    expect(
      resolvePluginUpdateSelection({
        installs: {
          "sakha-codex-app-server": createNpmInstall({
            spec: "sakha-codex-app-server@beta",
            installPath: "/tmp/sakha-codex-app-server",
            resolvedName: "sakha-codex-app-server",
          }),
        },
        rawId: "sakha-codex-app-server",
      }),
    ).toEqual({
      pluginIds: ["sakha-codex-app-server"],
    });
  });

  it("maps a bare scoped npm package update to the tracked plugin id", () => {
    expect(
      resolvePluginUpdateSelection({
        installs: {
          "lossless-sakha": createNpmInstall({
            spec: "@martian-engineering/lossless-sakha@0.9.0",
            installPath: "/tmp/lossless-sakha",
            resolvedName: "@martian-engineering/lossless-sakha",
          }),
        },
        rawId: "@martian-engineering/lossless-sakha",
      }),
    ).toEqual({
      pluginIds: ["lossless-sakha"],
      specOverrides: {
        "lossless-sakha": "@martian-engineering/lossless-sakha",
      },
    });
  });
});
