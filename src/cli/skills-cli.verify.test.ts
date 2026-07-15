// Skills CLI verify tests cover skill verification command behavior and diagnostics.
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Command } from "commander";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { registerSkillsCli } from "./skills-cli.js";

const mocks = vi.hoisted(() => {
  const runtimeStdout: string[] = [];
  const runtimeErrors: string[] = [];
  const defaultRuntime = {
    log: vi.fn(),
    error: vi.fn((value: unknown) => {
      runtimeErrors.push(String(value));
    }),
    writeStdout: vi.fn((value: string) => {
      runtimeStdout.push(value.endsWith("\n") ? value.slice(0, -1) : value);
    }),
    writeJson: vi.fn((value: unknown, space = 2) => {
      runtimeStdout.push(JSON.stringify(value, null, space > 0 ? space : undefined));
    }),
    exit: vi.fn((code: number) => {
      throw new Error(`__exit__:${code}`);
    }),
  };
  return {
    defaultRuntime,
    runtimeStdout,
    runtimeErrors,
    loadConfigMock: vi.fn(() => ({})),
    resolveAgentIdByWorkspacePathMock: vi.fn(
      (_config: unknown, _workspacePath: string): string | undefined => undefined,
    ),
    resolveDefaultAgentIdMock: vi.fn((_config: unknown) => "main"),
    resolveAgentWorkspaceDirMock: vi.fn((_config: unknown, _agentId: string) => ""),
    resolveSakhaHubBaseUrlMock: vi.fn((baseUrl?: string) =>
      (baseUrl ?? "https://sakhahub.ai").replace(/\/+$/, ""),
    ),
    fetchSakhaHubSkillVerificationMock: vi.fn(),
    fetchSakhaHubSkillCardMock: vi.fn(),
    noopAsync: vi.fn(),
  };
});

vi.mock("../runtime.js", () => ({
  defaultRuntime: mocks.defaultRuntime,
}));

vi.mock("../utils.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../utils.js")>()),
  CONFIG_DIR: "/tmp/sakha-config",
}));

vi.mock("../config/config.js", () => ({
  getRuntimeConfig: () => mocks.loadConfigMock(),
  loadConfig: () => mocks.loadConfigMock(),
}));

vi.mock("../agents/agent-scope.js", () => ({
  resolveAgentIdByWorkspacePath: (config: unknown, workspacePath: string) =>
    mocks.resolveAgentIdByWorkspacePathMock(config, workspacePath),
  resolveDefaultAgentId: (config: unknown) => mocks.resolveDefaultAgentIdMock(config),
  resolveAgentWorkspaceDir: (config: unknown, agentId: string) =>
    mocks.resolveAgentWorkspaceDirMock(config, agentId),
}));

vi.mock("../infra/sakhahub.js", () => ({
  downloadSakhaHubSkillArchive: mocks.noopAsync,
  fetchSakhaHubSkillCard: (...args: unknown[]) => mocks.fetchSakhaHubSkillCardMock(...args),
  fetchSakhaHubSkillDetail: mocks.noopAsync,
  fetchSakhaHubSkillVerification: (...args: unknown[]) =>
    mocks.fetchSakhaHubSkillVerificationMock(...args),
  resolveSakhaHubBaseUrl: (baseUrl?: string) => mocks.resolveSakhaHubBaseUrlMock(baseUrl),
  searchSakhaHubSkills: mocks.noopAsync,
}));

describe("skills verify CLI", () => {
  let workspaceDir: string;

  beforeEach(async () => {
    workspaceDir = await fs.mkdtemp(path.join(os.tmpdir(), "sakha-skill-verify-cli-"));
    mocks.runtimeStdout.length = 0;
    mocks.runtimeErrors.length = 0;
    mocks.resolveAgentWorkspaceDirMock.mockReset();
    mocks.resolveAgentWorkspaceDirMock.mockReturnValue(workspaceDir);
    mocks.fetchSakhaHubSkillVerificationMock.mockReset();
    mocks.fetchSakhaHubSkillCardMock.mockReset();
    mocks.defaultRuntime.log.mockClear();
    mocks.defaultRuntime.error.mockClear();
    mocks.defaultRuntime.writeStdout.mockClear();
    mocks.defaultRuntime.writeJson.mockClear();
    mocks.defaultRuntime.exit.mockClear();
  });

  afterEach(async () => {
    await fs.rm(workspaceDir, { recursive: true, force: true });
  });

  async function runCommand(argv: string[]) {
    const program = new Command();
    program.exitOverride();
    registerSkillsCli(program);
    try {
      await program.parseAsync(argv, { from: "user" });
    } catch (error) {
      if (error instanceof Error && error.message === "__exit__:0") {
        return;
      }
      throw error;
    }
  }

  async function writeInstalledGeneratedCardSkill() {
    const skillDir = path.join(workspaceDir, "skills", "agentreceipt");
    await fs.mkdir(path.join(skillDir, ".sakhahub"), { recursive: true });
    await fs.writeFile(path.join(skillDir, "SKILL.md"), "# Agent Receipt\n", "utf8");
    await fs.writeFile(
      path.join(skillDir, "skill-card.md"),
      "# Generated Skill Card\n\nThis file is added by SakhaHub during bundle assembly.\n",
      "utf8",
    );
    await fs.writeFile(
      path.join(skillDir, ".sakhahub", "origin.json"),
      `${JSON.stringify(
        {
          version: 1,
          registry: "https://private.example.com/sakhahub",
          slug: "agentreceipt",
          installedVersion: "1.2.3",
          installedAt: 123,
        },
        null,
        2,
      )}\n`,
      "utf8",
    );
    await fs.mkdir(path.join(workspaceDir, ".sakhahub"), { recursive: true });
    await fs.writeFile(
      path.join(workspaceDir, ".sakhahub", "lock.json"),
      `${JSON.stringify(
        {
          version: 1,
          skills: {
            agentreceipt: {
              version: "1.2.3",
              installedAt: 123,
              registry: "https://private.example.com/sakhahub",
            },
          },
        },
        null,
        2,
      )}\n`,
      "utf8",
    );
  }

  it("does not reject an installed bundle just because SakhaHub generated skill-card.md", async () => {
    await writeInstalledGeneratedCardSkill();
    mocks.fetchSakhaHubSkillVerificationMock.mockResolvedValueOnce({
      schema: "sakhahub.skill.verify.v1",
      ok: true,
      decision: "pass",
      reasons: [],
      skill: { slug: "agentreceipt" },
      publisher: { handle: "sakha" },
      version: { version: "1.2.3" },
      card: { available: true },
      artifact: {
        sourceFingerprint: "publisher-source-fingerprint-without-generated-card",
        bundleFingerprints: ["generated-bundle-fingerprint-with-skill-card"],
      },
      provenance: null,
      security: { status: "clean" },
      signature: { status: "unsigned" },
    });

    await runCommand(["skills", "verify", "agentreceipt"]);

    expect(mocks.fetchSakhaHubSkillVerificationMock).toHaveBeenCalledWith({
      slug: "agentreceipt",
      version: "1.2.3",
      tag: undefined,
      baseUrl: "https://private.example.com/sakhahub",
    });
    const payload = JSON.parse(mocks.runtimeStdout.at(-1) ?? "{}") as Record<string, unknown>;
    expect(payload.ok).toBe(true);
    expect(payload.artifact).toEqual({
      sourceFingerprint: "publisher-source-fingerprint-without-generated-card",
      bundleFingerprints: ["generated-bundle-fingerprint-with-skill-card"],
    });
    expect(mocks.defaultRuntime.exit).not.toHaveBeenCalled();
    expect(mocks.runtimeErrors).toStrictEqual([]);
  });

  it("verifies owner-qualified registry refs with explicit versions", async () => {
    mocks.fetchSakhaHubSkillVerificationMock.mockResolvedValueOnce({
      schema: "sakhahub.skill.verify.v1",
      ok: true,
      decision: "pass",
      reasons: [],
      skill: { slug: "weather" },
      publisher: { handle: "demo-owner" },
      version: { version: "2.0.0" },
      card: { available: true },
      artifact: { sourceFingerprint: "source-fp" },
      provenance: null,
      security: { status: "clean" },
      signature: { status: "unsigned" },
    });

    await runCommand(["skills", "verify", "@demo-owner/weather", "--version", "2.0.0"]);

    expect(mocks.fetchSakhaHubSkillVerificationMock).toHaveBeenCalledWith({
      slug: "weather",
      ownerHandle: "demo-owner",
      version: "2.0.0",
      tag: undefined,
      baseUrl: "https://sakhahub.ai",
    });
    const payload = JSON.parse(mocks.runtimeStdout.at(-1) ?? "{}") as {
      sakha?: { resolution?: { source?: string; selector?: string } };
    };
    expect(payload.sakha?.resolution).toMatchObject({
      source: "registry",
      selector: "version",
    });
    expect(mocks.defaultRuntime.exit).not.toHaveBeenCalled();
    expect(mocks.runtimeErrors).toStrictEqual([]);
  });

  it("prints cards for owner-qualified tag verification", async () => {
    mocks.fetchSakhaHubSkillVerificationMock.mockResolvedValueOnce({
      schema: "sakhahub.skill.verify.v1",
      ok: true,
      decision: "pass",
      reasons: [],
      skill: { slug: "weather" },
      publisher: { handle: "demo-owner" },
      version: { version: "2.0.0" },
      card: {
        available: true,
        url: "https://cards.example.test/generated/weather.md",
      },
      artifact: { sourceFingerprint: "source-fp" },
      provenance: null,
      security: { status: "clean" },
      signature: { status: "unsigned" },
    });
    mocks.fetchSakhaHubSkillCardMock.mockResolvedValueOnce("# Weather\n");

    await runCommand(["skills", "verify", "@demo-owner/weather", "--tag", "latest", "--card"]);

    expect(mocks.fetchSakhaHubSkillVerificationMock).toHaveBeenCalledWith({
      slug: "weather",
      ownerHandle: "demo-owner",
      version: undefined,
      tag: "latest",
      baseUrl: "https://sakhahub.ai",
    });
    expect(mocks.fetchSakhaHubSkillCardMock).toHaveBeenCalledWith({
      url: "https://cards.example.test/generated/weather.md",
      baseUrl: "https://sakhahub.ai",
    });
    expect(mocks.runtimeStdout.at(-1)).toBe("# Weather");
    expect(mocks.defaultRuntime.exit).not.toHaveBeenCalled();
    expect(mocks.runtimeErrors).toStrictEqual([]);
  });

  it("surfaces only server-verified source provenance in verify JSON", async () => {
    const sourceUrl = "https://github.com/sakha/skills/tree/main/agentreceipt";
    const verifiedSourceUrl =
      "https://github.com/sakha/skills/tree/0123456789abcdef0123456789abcdef01234567/agentreceipt";
    mocks.fetchSakhaHubSkillVerificationMock.mockResolvedValueOnce({
      schema: "sakhahub.skill.verify.v1",
      ok: true,
      decision: "pass",
      reasons: [],
      skill: { slug: "agentreceipt" },
      publisher: { handle: "sakha" },
      version: { version: "1.0.0" },
      card: { available: true },
      artifact: { sourceFingerprint: "source-fp" },
      provenance: {
        source: "server-resolved-github-import",
        kind: "github",
        url: sourceUrl,
        repo: "sakha/skills",
        ref: "main",
        commit: "0123456789abcdef0123456789abcdef01234567",
        path: "agentreceipt",
      },
      security: { status: "clean" },
      signature: { status: "unsigned" },
    });

    await runCommand(["skills", "verify", "agentreceipt"]);

    const payload = JSON.parse(mocks.runtimeStdout.at(-1) ?? "{}") as {
      sakha?: { verifiedSourceUrl?: string };
    };
    expect(payload.sakha?.verifiedSourceUrl).toBe(verifiedSourceUrl);
    expect(mocks.defaultRuntime.exit).not.toHaveBeenCalled();
    expect(mocks.runtimeErrors).toStrictEqual([]);
  });

  it("does not promote unavailable provenance URLs in verify JSON", async () => {
    mocks.fetchSakhaHubSkillVerificationMock.mockResolvedValueOnce({
      schema: "sakhahub.skill.verify.v1",
      ok: true,
      decision: "pass",
      reasons: [],
      skill: { slug: "agentreceipt" },
      publisher: { handle: "sakha" },
      version: { version: "1.0.0" },
      card: { available: true },
      artifact: { sourceFingerprint: "source-fp" },
      provenance: {
        source: "unavailable",
        url: "https://github.com/sakha/skills/tree/unverified/agentreceipt",
      },
      security: { status: "clean" },
      signature: { status: "unsigned" },
    });

    await runCommand(["skills", "verify", "agentreceipt"]);

    const payload = JSON.parse(mocks.runtimeStdout.at(-1) ?? "{}") as {
      sakha?: { verifiedSourceUrl?: string };
    };
    expect(payload.sakha?.verifiedSourceUrl).toBeUndefined();
    expect(mocks.defaultRuntime.exit).not.toHaveBeenCalled();
    expect(mocks.runtimeErrors).toStrictEqual([]);
  });
});
