/** Tests plugin install command handling and config updates. */
import fs from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { withTempHome } from "../../config/home-env.test-harness.js";
import type { SakhaConfig } from "../../config/types.sakha.js";
import { expectObjectFields, mockFirstObjectArg } from "../../test-utils/mock-call-assertions.js";
import { createCommandWorkspaceHarness } from "./commands-filesystem.test-support.js";
import { handlePluginsCommand } from "./commands-plugins.js";
import { buildPluginsCommandParams } from "./commands.test-harness.js";

const {
  installPluginFromNpmSpecMock,
  installPluginFromPathMock,
  installPluginFromSakhaHubMock,
  installPluginFromGitSpecMock,
  persistPluginInstallMock,
} = vi.hoisted(() => ({
  installPluginFromNpmSpecMock: vi.fn(),
  installPluginFromPathMock: vi.fn(),
  installPluginFromSakhaHubMock: vi.fn(),
  installPluginFromGitSpecMock: vi.fn(),
  persistPluginInstallMock: vi.fn(),
}));

vi.mock("../../plugins/install.js", async () => {
  const actual = await vi.importActual<typeof import("../../plugins/install.js")>(
    "../../plugins/install.js",
  );
  return {
    ...actual,
    installPluginFromNpmSpec: installPluginFromNpmSpecMock,
    installPluginFromPath: installPluginFromPathMock,
  };
});

vi.mock("../../plugins/sakhahub.js", async () => {
  const actual = await vi.importActual<typeof import("../../plugins/sakhahub.js")>(
    "../../plugins/sakhahub.js",
  );
  return {
    ...actual,
    installPluginFromSakhaHub: installPluginFromSakhaHubMock,
  };
});

vi.mock("../../plugins/git-install.js", async () => {
  const actual = await vi.importActual<typeof import("../../plugins/git-install.js")>(
    "../../plugins/git-install.js",
  );
  return {
    ...actual,
    installPluginFromGitSpec: installPluginFromGitSpecMock,
  };
});

vi.mock("../../cli/plugins-install-persist.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../cli/plugins-install-persist.js")>()),
  persistPluginInstall: persistPluginInstallMock,
}));

const workspaceHarness = createCommandWorkspaceHarness("sakha-command-plugins-install-");

function buildPluginsParams(
  commandBodyNormalized: string,
  workspaceDir: string,
  options: {
    cfg?: SakhaConfig;
    gatewayClientScopes?: string[];
    omitGatewayClientScopes?: boolean;
    senderIsOwner?: boolean;
  } = {},
) {
  const params = buildPluginsCommandParams({
    commandBodyNormalized,
    workspaceDir,
    ...(options.cfg ? { cfg: options.cfg } : {}),
    gatewayClientScopes: options.gatewayClientScopes ?? [
      "operator.admin",
      "operator.write",
      "operator.pairing",
    ],
  });
  if (options.senderIsOwner !== undefined) {
    params.command.senderIsOwner = options.senderIsOwner;
  }
  if (options.omitGatewayClientScopes) {
    delete params.ctx.GatewayClientScopes;
  }
  return params;
}

function expectPersistedInstall(pluginId: string, expectedInstall: Record<string, unknown>): void {
  const persisted = mockFirstObjectArg(persistPluginInstallMock);
  expect(persisted.pluginId).toBe(pluginId);
  const snapshot = persisted.snapshot as Record<string, unknown>;
  const writeOptions = snapshot.writeOptions as Record<string, unknown>;
  expectObjectFields(persisted.snapshot, {
    writeOptions: expect.objectContaining({
      assertConfigPathForWrite: expect.any(Function),
      expectedConfigPath: expect.stringContaining("sakha.json"),
      ownedConfigPathForWrite: expect.stringContaining("sakha.json"),
    }),
  });
  expect(writeOptions).not.toHaveProperty("basePluginMetadataSnapshot");
  expectObjectFields(persisted.install, expectedInstall);
}

describe("handleCommands /plugins install", () => {
  afterEach(async () => {
    installPluginFromNpmSpecMock.mockReset();
    installPluginFromPathMock.mockReset();
    installPluginFromSakhaHubMock.mockReset();
    installPluginFromGitSpecMock.mockReset();
    persistPluginInstallMock.mockReset();
    await workspaceHarness.cleanupWorkspaces();
  });

  it("passes the active config to npm install policy preflight", async () => {
    const policyConfig: SakhaConfig = {
      commands: {
        text: true,
        plugins: true,
      },
      plugins: {
        enabled: true,
      },
      security: {
        installPolicy: {
          enabled: true,
          exec: {
            source: "exec",
            command: process.execPath,
            args: ["-e", "process.exit(1)"],
            allowInsecurePath: true,
          },
        },
      },
    };
    installPluginFromNpmSpecMock.mockResolvedValue({
      ok: true,
      pluginId: "policy-plugin",
      targetDir: "/tmp/policy-plugin",
      version: "1.0.0",
      extensions: ["index.js"],
      npmResolution: {
        name: "@acme/policy-plugin",
        version: "1.0.0",
        resolvedSpec: "@acme/policy-plugin@1.0.0",
      },
    });
    persistPluginInstallMock.mockResolvedValue({});

    await withTempHome("sakha-command-plugins-home-", async (home) => {
      await fs.writeFile(
        path.join(home, ".sakha", "sakha.json"),
        `${JSON.stringify(policyConfig, null, 2)}\n`,
      );
      const workspaceDir = await workspaceHarness.createWorkspace();
      const params = buildPluginsParams(
        "/plugins install @acme/policy-plugin@1.0.0",
        workspaceDir,
        { cfg: policyConfig },
      );

      const result = await handlePluginsCommand(params, true);

      if (result === null) {
        throw new Error("expected plugin install result");
      }
      expect(result.reply?.text).toContain('Installed plugin "policy-plugin"');
      expectObjectFields(mockFirstObjectArg(installPluginFromNpmSpecMock), {
        spec: "@acme/policy-plugin@1.0.0",
        config: policyConfig,
      });
      expectPersistedInstall("policy-plugin", {
        source: "npm",
        spec: "@acme/policy-plugin@1.0.0",
        installPath: "/tmp/policy-plugin",
        version: "1.0.0",
      });
    });
  });

  it("installs a plugin from a local path", async () => {
    installPluginFromPathMock.mockResolvedValue({
      ok: true,
      pluginId: "path-install-plugin",
      targetDir: "/tmp/path-install-plugin",
      version: "0.0.1",
      extensions: ["index.js"],
    });
    persistPluginInstallMock.mockResolvedValue({});

    await withTempHome("sakha-command-plugins-home-", async () => {
      const workspaceDir = await workspaceHarness.createWorkspace();
      const pluginDir = path.join(workspaceDir, "fixtures", "path-install-plugin");
      await fs.mkdir(pluginDir, { recursive: true });

      const params = buildPluginsParams(`/plugins install ${pluginDir}`, workspaceDir);
      const result = await handlePluginsCommand(params, true);
      if (result === null) {
        throw new Error("expected plugin install result");
      }
      expect(result.reply?.text).toContain('Installed plugin "path-install-plugin"');
      expect(mockFirstObjectArg(installPluginFromPathMock).path).toBe(pluginDir);
      expectPersistedInstall("path-install-plugin", {
        source: "path",
        sourcePath: pluginDir,
        installPath: "/tmp/path-install-plugin",
        version: "0.0.1",
      });
    });
  });

  it("blocks channel-authorized non-owner plugin installs before installer side effects", async () => {
    await withTempHome("sakha-command-plugins-home-", async () => {
      const workspaceDir = await workspaceHarness.createWorkspace();
      const pluginDir = path.join(workspaceDir, "fixtures", "channel-installed-plugin");
      await fs.mkdir(pluginDir, { recursive: true });

      const params = buildPluginsParams(`/plugins install ${pluginDir}`, workspaceDir, {
        omitGatewayClientScopes: true,
        senderIsOwner: false,
      });
      params.command.channel = "telegram";
      params.command.channelId = "telegram";
      params.command.surface = "telegram";
      params.command.senderId = "telegram-user-3";
      params.command.isAuthorizedSender = true;
      params.ctx.Provider = "telegram";
      params.ctx.Surface = "telegram";

      const result = await handlePluginsCommand(params, true);

      expect(result?.shouldContinue).toBe(false);
      expect(installPluginFromPathMock).not.toHaveBeenCalled();
      expect(persistPluginInstallMock).not.toHaveBeenCalled();
    });
  });

  it("allows gateway clients with operator.admin to install plugins", async () => {
    installPluginFromPathMock.mockResolvedValue({
      ok: true,
      pluginId: "gateway-admin-plugin",
      targetDir: "/tmp/gateway-admin-plugin",
      version: "0.0.1",
      extensions: ["index.js"],
    });
    persistPluginInstallMock.mockResolvedValue({});

    await withTempHome("sakha-command-plugins-home-", async () => {
      const workspaceDir = await workspaceHarness.createWorkspace();
      const pluginDir = path.join(workspaceDir, "fixtures", "gateway-admin-plugin");
      await fs.mkdir(pluginDir, { recursive: true });

      const params = buildPluginsParams(`/plugins install ${pluginDir}`, workspaceDir, {
        gatewayClientScopes: ["operator.admin", "operator.write"],
        senderIsOwner: false,
      });

      const result = await handlePluginsCommand(params, true);

      expect(result?.shouldContinue).toBe(false);
      expect(result?.reply?.text).toContain('Installed plugin "gateway-admin-plugin"');
      expect(mockFirstObjectArg(installPluginFromPathMock).path).toBe(pluginDir);
      expectPersistedInstall("gateway-admin-plugin", {
        source: "path",
        sourcePath: pluginDir,
        installPath: "/tmp/gateway-admin-plugin",
        version: "0.0.1",
      });
    });
  });

  it("installs from an explicit sakhahub: spec", async () => {
    installPluginFromSakhaHubMock.mockResolvedValue({
      ok: true,
      pluginId: "sakhahub-demo",
      targetDir: "/tmp/sakhahub-demo",
      version: "1.2.3",
      extensions: ["index.js"],
      packageName: "@sakha/sakhahub-demo",
      sakhahub: {
        source: "sakhahub",
        sakhahubUrl: "https://sakhahub.ai",
        sakhahubPackage: "@sakha/sakhahub-demo",
        sakhahubFamily: "code-plugin",
        sakhahubChannel: "official",
        version: "1.2.3",
        integrity: "sha512-demo",
        resolvedAt: "2026-03-22T12:00:00.000Z",
        artifactKind: "npm-pack",
        artifactFormat: "tgz",
        npmIntegrity: "sha512-npm-pack",
        npmShasum: "a".repeat(40),
        npmTarballName: "sakhahub-demo-1.2.3.tgz",
        sakhahubTrustDisposition: "review-recommended",
        sakhahubTrustScanStatus: "pending",
        sakhahubTrustReasons: ["scan:pending"],
        sakhahubTrustPending: true,
        sakhahubTrustCheckedAt: "2026-03-22T11:59:59.000Z",
      },
    });
    persistPluginInstallMock.mockResolvedValue({});

    await withTempHome("sakha-command-plugins-home-", async () => {
      const workspaceDir = await workspaceHarness.createWorkspace();
      const params = buildPluginsParams(
        "/plugins install sakhahub:@sakha/sakhahub-demo@1.2.3",
        workspaceDir,
      );
      const result = await handlePluginsCommand(params, true);
      if (result === null) {
        throw new Error("expected plugin install result");
      }
      expect(result.reply?.text).toContain('Installed plugin "sakhahub-demo"');
      expect(mockFirstObjectArg(installPluginFromSakhaHubMock).spec).toBe(
        "sakhahub:@sakha/sakhahub-demo@1.2.3",
      );
      expectPersistedInstall("sakhahub-demo", {
        source: "sakhahub",
        spec: "sakhahub:@sakha/sakhahub-demo@1.2.3",
        installPath: "/tmp/sakhahub-demo",
        version: "1.2.3",
        integrity: "sha512-demo",
        sakhahubPackage: "@sakha/sakhahub-demo",
        sakhahubChannel: "official",
        artifactKind: "npm-pack",
        artifactFormat: "tgz",
        npmIntegrity: "sha512-npm-pack",
        npmShasum: "a".repeat(40),
        npmTarballName: "sakhahub-demo-1.2.3.tgz",
        sakhahubTrustDisposition: "review-recommended",
        sakhahubTrustScanStatus: "pending",
        sakhahubTrustReasons: ["scan:pending"],
        sakhahubTrustPending: true,
        sakhahubTrustCheckedAt: "2026-03-22T11:59:59.000Z",
      });
    });
  });

  it("includes non-blocking SakhaHub warnings in successful chat install replies", async () => {
    const warning =
      'SakhaHub trust warning for "@sakha/sakhahub-demo@1.2.3": scan=pending; reasons=pending.';
    const richWarning = `\u001b[33m${warning}\u001b[39m`;
    installPluginFromSakhaHubMock.mockImplementation(async (params: unknown) => {
      if (!params || typeof params !== "object" || !("logger" in params)) {
        throw new Error("expected SakhaHub install logger");
      }
      const logger = params.logger;
      if (
        !logger ||
        typeof logger !== "object" ||
        !("warn" in logger) ||
        typeof logger.warn !== "function"
      ) {
        throw new Error("expected SakhaHub install warn logger");
      }
      logger.warn(richWarning);
      return {
        ok: true,
        pluginId: "sakhahub-demo",
        targetDir: "/tmp/sakhahub-demo",
        version: "1.2.3",
        extensions: ["index.js"],
        packageName: "@sakha/sakhahub-demo",
        sakhahub: {
          source: "sakhahub",
          sakhahubUrl: "https://sakhahub.ai",
          sakhahubPackage: "@sakha/sakhahub-demo",
          sakhahubFamily: "code-plugin",
          sakhahubChannel: "official",
          version: "1.2.3",
          integrity: "sha512-demo",
          resolvedAt: "2026-03-22T12:00:00.000Z",
        },
      };
    });
    persistPluginInstallMock.mockResolvedValue({});

    await withTempHome("sakha-command-plugins-home-", async () => {
      const workspaceDir = await workspaceHarness.createWorkspace();
      const params = buildPluginsParams(
        "/plugins install sakhahub:@sakha/sakhahub-demo@1.2.3",
        workspaceDir,
      );
      const result = await handlePluginsCommand(params, true);
      if (result === null) {
        throw new Error("expected plugin install result");
      }
      expect(result.reply?.text).toContain('Installed plugin "sakhahub-demo"');
      expect(result.reply?.text).toContain(warning);
      expect(result.reply?.text).not.toContain("\u001b");
      expect(mockFirstObjectArg(installPluginFromSakhaHubMock).logger).toEqual(
        expect.objectContaining({ terminalLinks: false }),
      );
      expectPersistedInstall("sakhahub-demo", {
        source: "sakhahub",
        spec: "sakhahub:@sakha/sakhahub-demo@1.2.3",
        installPath: "/tmp/sakhahub-demo",
      });
    });
  });

  it("reports risky SakhaHub install failures without persisting install metadata", async () => {
    const warning =
      'SakhaHub trust warning for "@sakha/risky-demo@1.2.3": scan=suspicious; moderation=none; blockedFromDownload=false; pending=false; stale=false; reasons=payload_string. Risk signals: scan status suspicious, payload_string.';
    installPluginFromSakhaHubMock.mockResolvedValue({
      ok: false,
      code: "sakhahub_risk_acknowledgement_required",
      error:
        'SakhaHub release "@sakha/risky-demo@1.2.3" has trust warnings. Review the package and rerun with --acknowledge-sakhahub-risk to continue.',
      warning,
    });

    await withTempHome("sakha-command-plugins-home-", async () => {
      const workspaceDir = await workspaceHarness.createWorkspace();
      const params = buildPluginsParams(
        "/plugins install sakhahub:@sakha/risky-demo@1.2.3",
        workspaceDir,
      );
      const result = await handlePluginsCommand(params, true);
      if (result === null) {
        throw new Error("expected plugin install result");
      }

      expect(result.reply?.text).toContain("has trust warnings");
      expect(result.reply?.text).toContain("scan=suspicious");
      expect(result.reply?.text).toContain("payload_string");
      expect(result.reply?.text).toContain("--acknowledge-sakhahub-risk");
      expect(result.reply?.text).toContain("local sakha plugins install command");
      expect(result.reply?.text).toContain("trusted shell");
      expect(mockFirstObjectArg(installPluginFromSakhaHubMock).spec).toBe(
        "sakhahub:@sakha/risky-demo@1.2.3",
      );
      expect(persistPluginInstallMock).not.toHaveBeenCalled();
    });
  });

  it("includes SakhaHub trust details for blocked chat install failures", async () => {
    const warning =
      'SakhaHub trust warning for "@sakha/blocked-demo@1.2.3": scan=suspicious; moderation=blocked; blockedFromDownload=true; pending=false; stale=false; reasons=payload_string. Risk signals: blocked from download, scan status suspicious, moderation state blocked, payload_string.';
    installPluginFromSakhaHubMock.mockResolvedValue({
      ok: false,
      code: "sakhahub_download_blocked",
      error: 'SakhaHub release "@sakha/blocked-demo@1.2.3" is blocked from download by SakhaHub.',
      warning,
    });

    await withTempHome("sakha-command-plugins-home-", async () => {
      const workspaceDir = await workspaceHarness.createWorkspace();
      const params = buildPluginsParams(
        "/plugins install sakhahub:@sakha/blocked-demo@1.2.3",
        workspaceDir,
      );
      const result = await handlePluginsCommand(params, true);
      if (result === null) {
        throw new Error("expected plugin install result");
      }

      expect(result.reply?.text).toContain("blocked from download");
      expect(result.reply?.text).toContain("scan=suspicious");
      expect(result.reply?.text).toContain("moderation=blocked");
      expect(result.reply?.text).toContain("payload_string");
      expect(persistPluginInstallMock).not.toHaveBeenCalled();
    });
  });

  it("refuses plugin installs in Nix mode before package installer side effects", async () => {
    const previousNixMode = process.env.SAKHA_NIX_MODE;
    process.env.SAKHA_NIX_MODE = "1";
    try {
      await withTempHome("sakha-command-plugins-home-", async () => {
        const workspaceDir = await workspaceHarness.createWorkspace();
        const params = buildPluginsParams("/plugins install @acme/demo", workspaceDir);
        const result = await handlePluginsCommand(params, true);
        if (result === null) {
          throw new Error("expected plugin install result");
        }

        expect(result.reply?.text).toContain("SAKHA_NIX_MODE=1");
        expect(result.reply?.text).toContain("nix-sakha#quick-start");
        expect(installPluginFromNpmSpecMock).not.toHaveBeenCalled();
        expect(installPluginFromPathMock).not.toHaveBeenCalled();
        expect(installPluginFromSakhaHubMock).not.toHaveBeenCalled();
        expect(installPluginFromGitSpecMock).not.toHaveBeenCalled();
        expect(persistPluginInstallMock).not.toHaveBeenCalled();
      });
    } finally {
      if (previousNixMode === undefined) {
        delete process.env.SAKHA_NIX_MODE;
      } else {
        process.env.SAKHA_NIX_MODE = previousNixMode;
      }
    }
  });

  it("refuses installs through a root include before package installer side effects", async () => {
    await withTempHome("sakha-command-plugins-home-", async (home) => {
      const sharedConfigPath = path.join(home, ".sakha", "shared.json5");
      await fs.writeFile(sharedConfigPath, `${JSON.stringify({ plugins: {} }, null, 2)}\n`);
      await fs.writeFile(
        path.join(home, ".sakha", "sakha.json"),
        `${JSON.stringify({ $include: "./shared.json5" }, null, 2)}\n`,
      );
      const workspaceDir = await workspaceHarness.createWorkspace();
      const params = buildPluginsParams("/plugins install @acme/demo", workspaceDir);

      const result = await handlePluginsCommand(params, true);

      if (result === null) {
        throw new Error("expected plugin install result");
      }
      expect(result.reply?.text).toContain("unsupported $include shape at the root");
      expect(installPluginFromNpmSpecMock).not.toHaveBeenCalled();
      expect(installPluginFromPathMock).not.toHaveBeenCalled();
      expect(installPluginFromSakhaHubMock).not.toHaveBeenCalled();
      expect(installPluginFromGitSpecMock).not.toHaveBeenCalled();
      expect(persistPluginInstallMock).not.toHaveBeenCalled();
    });
  });

  it("installs from an explicit git: spec", async () => {
    installPluginFromGitSpecMock.mockResolvedValue({
      ok: true,
      pluginId: "git-demo",
      targetDir: "/tmp/git-demo",
      version: "1.2.3",
      extensions: ["index.js"],
      git: {
        url: "https://github.com/acme/git-demo.git",
        ref: "v1.2.3",
        commit: "abc123",
        resolvedAt: "2026-04-30T12:00:00.000Z",
      },
    });
    persistPluginInstallMock.mockResolvedValue({});

    await withTempHome("sakha-command-plugins-home-", async () => {
      const workspaceDir = await workspaceHarness.createWorkspace();
      const params = buildPluginsParams(
        "/plugins install git:github.com/acme/git-demo@v1.2.3",
        workspaceDir,
      );
      const result = await handlePluginsCommand(params, true);
      if (result === null) {
        throw new Error("expected plugin install result");
      }
      expect(result.reply?.text).toContain('Installed plugin "git-demo"');
      expect(mockFirstObjectArg(installPluginFromGitSpecMock).spec).toBe(
        "git:github.com/acme/git-demo@v1.2.3",
      );
      expectPersistedInstall("git-demo", {
        source: "git",
        spec: "git:github.com/acme/git-demo@v1.2.3",
        installPath: "/tmp/git-demo",
        version: "1.2.3",
        gitUrl: "https://github.com/acme/git-demo.git",
        gitRef: "v1.2.3",
        gitCommit: "abc123",
      });
    });
  });

  it("treats /plugin add as an install alias", async () => {
    installPluginFromSakhaHubMock.mockResolvedValue({
      ok: true,
      pluginId: "alias-demo",
      targetDir: "/tmp/alias-demo",
      version: "1.0.0",
      extensions: ["index.js"],
      packageName: "@sakha/alias-demo",
      sakhahub: {
        source: "sakhahub",
        sakhahubUrl: "https://sakhahub.ai",
        sakhahubPackage: "@sakha/alias-demo",
        sakhahubFamily: "code-plugin",
        sakhahubChannel: "official",
        version: "1.0.0",
        integrity: "sha512-alias",
        resolvedAt: "2026-03-23T12:00:00.000Z",
      },
    });
    persistPluginInstallMock.mockResolvedValue({});

    await withTempHome("sakha-command-plugins-home-", async () => {
      const workspaceDir = await workspaceHarness.createWorkspace();
      const params = buildPluginsParams(
        "/plugin add sakhahub:@sakha/alias-demo@1.0.0",
        workspaceDir,
      );
      const result = await handlePluginsCommand(params, true);
      if (result === null) {
        throw new Error("expected plugin install result");
      }
      expect(result.reply?.text).toContain('Installed plugin "alias-demo"');
      expect(mockFirstObjectArg(installPluginFromSakhaHubMock).spec).toBe(
        "sakhahub:@sakha/alias-demo@1.0.0",
      );
    });
  });

  it("trusts catalog npm package installs with alternate selectors", async () => {
    installPluginFromNpmSpecMock.mockResolvedValue({
      ok: true,
      pluginId: "wecom-sakha-plugin",
      targetDir: "/tmp/wecom-sakha-plugin",
      version: "2026.4.23",
      extensions: ["index.js"],
      npmResolution: {
        name: "@wecom/wecom-sakha-plugin",
        version: "2026.4.23",
        resolvedSpec: "@wecom/wecom-sakha-plugin@2026.4.23",
        integrity: "sha512-wecom",
        resolvedAt: "2026-05-04T20:00:00.000Z",
      },
    });
    persistPluginInstallMock.mockResolvedValue({});

    await withTempHome("sakha-command-plugins-home-", async () => {
      const workspaceDir = await workspaceHarness.createWorkspace();
      const params = buildPluginsParams(
        "/plugins install @wecom/wecom-sakha-plugin@latest",
        workspaceDir,
      );
      const result = await handlePluginsCommand(params, true);
      if (result === null) {
        throw new Error("expected plugin install result");
      }
      expect(result.reply?.text).toContain('Installed plugin "wecom-sakha-plugin"');
      const npmInstallArgs = mockFirstObjectArg(installPluginFromNpmSpecMock);
      expectObjectFields(npmInstallArgs, {
        spec: "@wecom/wecom-sakha-plugin@latest",
        expectedPluginId: "wecom-sakha-plugin",
        trustedSourceLinkedOfficialInstall: true,
      });
      expect(npmInstallArgs.expectedIntegrity).toBeUndefined();
      expectPersistedInstall("wecom-sakha-plugin", {
        source: "npm",
        spec: "@wecom/wecom-sakha-plugin@latest",
        installPath: "/tmp/wecom-sakha-plugin",
        version: "2026.4.23",
        resolvedName: "@wecom/wecom-sakha-plugin",
        resolvedVersion: "2026.4.23",
      });
    });
  });
});
