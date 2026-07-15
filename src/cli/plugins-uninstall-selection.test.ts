// Plugin uninstall selection tests cover CLI uninstall target matching.
import { describe, expect, it } from "vitest";
import type { SakhaConfig } from "../config/config.js";
import { resolvePluginUninstallId } from "./plugins-uninstall-selection.js";

describe("resolvePluginUninstallId", () => {
  it("accepts the recorded SakhaHub spec as an uninstall target", () => {
    const result = resolvePluginUninstallId({
      rawId: "sakhahub:linkmind-context",
      config: {
        plugins: {
          entries: {
            "linkmind-context": { enabled: true },
          },
          installs: {
            "linkmind-context": {
              source: "npm",
              spec: "sakhahub:linkmind-context",
              sakhahubPackage: "linkmind-context",
            },
          },
        },
      } as SakhaConfig,
      plugins: [{ id: "linkmind-context", name: "linkmind-context" }],
    });

    expect(result.pluginId).toBe("linkmind-context");
  });

  it("accepts a versionless SakhaHub spec when the install was pinned", () => {
    const result = resolvePluginUninstallId({
      rawId: "sakhahub:linkmind-context",
      config: {
        plugins: {
          entries: {
            "linkmind-context": { enabled: true },
          },
          installs: {
            "linkmind-context": {
              source: "npm",
              spec: "sakhahub:linkmind-context@1.2.3",
            },
          },
        },
      } as SakhaConfig,
      plugins: [{ id: "linkmind-context", name: "linkmind-context" }],
    });

    expect(result.pluginId).toBe("linkmind-context");
  });
});
