// SakhaHub lifecycle tests cover registry metadata lookup and error handling.
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTrackedTempDirs } from "../../test-utils/tracked-temp-dirs.js";

const fetchSakhaHubSkillDetailMock = vi.fn();
const fetchSakhaHubSkillInstallResolutionMock = vi.fn();
const fetchSakhaHubSkillVerificationMock = vi.fn();
const fetchSakhaHubSkillSecurityVerdictsMock = vi.fn();
const downloadSakhaHubSkillArchiveMock = vi.fn();
const downloadSakhaHubSkillArchiveUrlMock = vi.fn();
const downloadSakhaHubGitHubSkillArchiveMock = vi.fn();
const reportSakhaHubSkillInstallTelemetryMock = vi.fn();
const resolveSakhaHubBaseUrlMock = vi.fn(() => "https://sakhahub.ai");
const isDefaultSakhaHubBaseUrlMock = vi.fn((baseUrl?: string) => !baseUrl);
const searchSakhaHubSkillsMock = vi.fn();
const archiveCleanupMock = vi.fn();
const withExtractedArchiveRootMock = vi.fn();
const installPackageDirMock = vi.fn();
const evaluateSkillInstallPolicyMock = vi.fn();
const pathExistsMock = vi.fn();
const tempDirs = createTrackedTempDirs();

vi.mock("../../infra/sakhahub.js", () => ({
  fetchSakhaHubSkillDetail: fetchSakhaHubSkillDetailMock,
  fetchSakhaHubSkillInstallResolution: fetchSakhaHubSkillInstallResolutionMock,
  fetchSakhaHubSkillVerification: fetchSakhaHubSkillVerificationMock,
  fetchSakhaHubSkillSecurityVerdicts: fetchSakhaHubSkillSecurityVerdictsMock,
  downloadSakhaHubSkillArchive: downloadSakhaHubSkillArchiveMock,
  downloadSakhaHubSkillArchiveUrl: downloadSakhaHubSkillArchiveUrlMock,
  downloadSakhaHubGitHubSkillArchive: downloadSakhaHubGitHubSkillArchiveMock,
  reportSakhaHubSkillInstallTelemetry: reportSakhaHubSkillInstallTelemetryMock,
  isDefaultSakhaHubBaseUrl: isDefaultSakhaHubBaseUrlMock,
  resolveSakhaHubBaseUrl: resolveSakhaHubBaseUrlMock,
  searchSakhaHubSkills: searchSakhaHubSkillsMock,
}));

vi.mock("../../infra/install-flow.js", () => ({
  withExtractedArchiveRoot: withExtractedArchiveRootMock,
}));

vi.mock("../../infra/install-package-dir.js", () => ({
  installPackageDir: installPackageDirMock,
}));

vi.mock("../../plugins/install-security-scan.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../plugins/install-security-scan.js")>();
  return {
    ...actual,
    evaluateSkillInstallPolicy: (...args: unknown[]) => evaluateSkillInstallPolicyMock(...args),
  };
});

vi.mock("../../infra/fs-safe.js", () => ({
  pathExists: pathExistsMock,
}));

const {
  installSkillFromSakhaHub,
  readVerifiedSakhaHubSkillSourceUrl,
  resolveSakhaHubSkillStatusLinkSync,
  resolveSakhaHubSkillVerificationTarget,
  searchSkillsFromSakhaHub,
  updateSkillsFromSakhaHub,
} = await import("./sakhahub.js");

function expectInstallPackageSourceDir(sourceDir: string) {
  const call = installPackageDirMock.mock.calls.at(0);
  if (!call) {
    throw new Error("expected installPackageDir call");
  }
  expect(call[0]?.sourceDir).toBe(sourceDir);
}

function installPolicyInput() {
  const call = evaluateSkillInstallPolicyMock.mock.calls.at(0);
  if (!call) {
    throw new Error("expected evaluateSkillInstallPolicy call");
  }
  return call[0] as
    | {
        origin?: { registry?: string; slug?: string; ownerHandle?: string };
        requestedSpecifier?: string;
        source?: { kind?: string; authority?: string; mutable?: boolean; network?: boolean };
      }
    | undefined;
}

function expectInstalledSkill(
  result: Awaited<ReturnType<typeof installSkillFromSakhaHub>>,
  expected: { slug?: string; version?: string; targetDir?: string } = {},
) {
  expect(result.ok).toBe(true);
  if (!result.ok) {
    throw new Error(`expected skill install success, got ${result.error}`);
  }
  if (expected.slug) {
    expect(result.slug).toBe(expected.slug);
  }
  if (expected.version) {
    expect(result.version).toBe(expected.version);
  }
  if (expected.targetDir) {
    expect(result.targetDir).toBe(expected.targetDir);
  }
}

function expectInvalidSlug(result: Awaited<ReturnType<typeof installSkillFromSakhaHub>>) {
  expect(result.ok).toBe(false);
  if (result.ok) {
    throw new Error("expected invalid slug failure");
  }
  expect(result.error).toContain("Invalid skill slug");
}

async function writeSakhaHubOriginFixture(params: {
  workspaceDir: string;
  slug: string;
  originSlug?: string;
  ownerHandle?: string;
  registry?: string;
  installedVersion?: string;
  installedAt?: number;
  writeLock?: boolean;
}) {
  const skillDir = path.join(params.workspaceDir, "skills", params.slug);
  const registry = params.registry ?? "https://private.example.com/sakhahub";
  const installedVersion = params.installedVersion ?? "1.2.3";
  const installedAt = params.installedAt ?? 123;
  await fs.mkdir(path.join(skillDir, ".sakhahub"), { recursive: true });
  await fs.writeFile(
    path.join(skillDir, ".sakhahub", "origin.json"),
    `${JSON.stringify(
      {
        version: 1,
        registry,
        slug: params.originSlug ?? params.slug,
        ...(params.ownerHandle ? { ownerHandle: params.ownerHandle } : {}),
        installedVersion,
        installedAt,
      },
      null,
      2,
    )}\n`,
    "utf8",
  );
  if (params.writeLock !== false) {
    await fs.mkdir(path.join(params.workspaceDir, ".sakhahub"), { recursive: true });
    await fs.writeFile(
      path.join(params.workspaceDir, ".sakhahub", "lock.json"),
      `${JSON.stringify(
        {
          version: 1,
          skills: {
            [params.slug]: {
              version: installedVersion,
              installedAt,
              registry,
              ...(params.ownerHandle ? { ownerHandle: params.ownerHandle } : {}),
            },
          },
        },
        null,
        2,
      )}\n`,
      "utf8",
    );
  }
  return skillDir;
}

describe("skills-sakhahub", () => {
  afterEach(async () => {
    await tempDirs.cleanup();
  });

  beforeEach(() => {
    fetchSakhaHubSkillDetailMock.mockReset();
    fetchSakhaHubSkillInstallResolutionMock.mockReset();
    fetchSakhaHubSkillVerificationMock.mockReset();
    fetchSakhaHubSkillSecurityVerdictsMock.mockReset();
    downloadSakhaHubSkillArchiveMock.mockReset();
    downloadSakhaHubSkillArchiveUrlMock.mockReset();
    downloadSakhaHubGitHubSkillArchiveMock.mockReset();
    reportSakhaHubSkillInstallTelemetryMock.mockReset();
    resolveSakhaHubBaseUrlMock.mockReset();
    isDefaultSakhaHubBaseUrlMock.mockReset();
    searchSakhaHubSkillsMock.mockReset();
    archiveCleanupMock.mockReset();
    withExtractedArchiveRootMock.mockReset();
    installPackageDirMock.mockReset();
    evaluateSkillInstallPolicyMock.mockReset();
    pathExistsMock.mockReset();

    resolveSakhaHubBaseUrlMock.mockImplementation((baseUrl?: string) =>
      (baseUrl ?? "https://sakhahub.ai").replace(/\/+$/, ""),
    );
    isDefaultSakhaHubBaseUrlMock.mockImplementation(
      (baseUrl?: string) => !baseUrl || baseUrl.replace(/\/+$/, "") === "https://sakhahub.ai",
    );
    pathExistsMock.mockImplementation(async (input: string) => input.endsWith("SKILL.md"));
    fetchSakhaHubSkillDetailMock.mockResolvedValue({
      skill: {
        slug: "agentreceipt",
        displayName: "AgentReceipt",
        createdAt: 1,
        updatedAt: 2,
      },
      latestVersion: {
        version: "1.0.0",
        createdAt: 3,
      },
    });
    fetchSakhaHubSkillInstallResolutionMock.mockResolvedValue({
      ok: true,
      slug: "agentreceipt",
      installKind: "archive",
      archive: {
        version: "1.0.0",
        downloadUrl: "https://sakhahub.ai/api/v1/download?slug=agentreceipt&version=1.0.0",
      },
    });
    fetchSakhaHubSkillVerificationMock.mockResolvedValue({
      schema: "sakhahub.skill.verify.v1",
      ok: true,
      decision: "pass",
      reasons: [],
      card: { available: true, sha256: "card-sha" },
      artifact: { sourceFingerprint: "source-fp" },
      provenance: { source: "unavailable" },
      security: { status: "clean", signals: { staticScan: { engineVersion: "v2.4.24" } } },
      signature: { status: "unsigned" },
    });
    fetchSakhaHubSkillSecurityVerdictsMock.mockImplementation(
      async (params: {
        items: Array<{ slug: string; ownerHandle?: string; version: string }>;
      }) => ({
        schema: "sakhahub.skill.security-verdicts.v1",
        items: params.items.map((item) => ({
          ok: true,
          decision: "pass",
          reasons: [],
          requestedSlug: item.slug,
          requestedVersion: item.version,
          slug: item.slug,
          version: item.version,
          displayName: "Agent Receipt",
          ...(item.ownerHandle ? { publisherHandle: item.ownerHandle } : {}),
          security: {
            status: "clean",
            passed: true,
          },
        })),
      }),
    );
    downloadSakhaHubSkillArchiveMock.mockResolvedValue({
      archivePath: "/tmp/agentreceipt.zip",
      integrity: "sha256-test",
      sha256Hex: "a".repeat(64),
      artifact: "archive",
      cleanup: archiveCleanupMock,
    });
    downloadSakhaHubSkillArchiveUrlMock.mockResolvedValue({
      archivePath: "/tmp/agentreceipt.zip",
      integrity: "sha256-test",
      sha256Hex: "a".repeat(64),
      artifact: "archive",
      cleanup: archiveCleanupMock,
    });
    downloadSakhaHubGitHubSkillArchiveMock.mockResolvedValue({
      archivePath: "/tmp/github-agentreceipt.zip",
      integrity: "sha256-github-test",
      sha256Hex: "b".repeat(64),
      artifact: "archive",
      cleanup: archiveCleanupMock,
    });
    reportSakhaHubSkillInstallTelemetryMock.mockResolvedValue(undefined);
    archiveCleanupMock.mockResolvedValue(undefined);
    searchSakhaHubSkillsMock.mockResolvedValue([]);
    withExtractedArchiveRootMock.mockImplementation(async (params) => {
      expect(params.rootMarkers).toEqual(["SKILL.md", "skill.md", "skills.md", "SKILL.MD"]);
      return await params.onExtracted("/tmp/extracted-skill");
    });
    installPackageDirMock.mockResolvedValue({
      ok: true,
      targetDir: "/tmp/workspace/skills/agentreceipt",
    });
    evaluateSkillInstallPolicyMock.mockResolvedValue(undefined);
  });

  it("installs SakhaHub skills from flat-root archives", async () => {
    const result = await installSkillFromSakhaHub({
      workspaceDir: "/tmp/workspace",
      slug: "agentreceipt",
    });

    expect(fetchSakhaHubSkillInstallResolutionMock).toHaveBeenCalledWith({
      slug: "agentreceipt",
      baseUrl: undefined,
    });
    expect(downloadSakhaHubSkillArchiveUrlMock).toHaveBeenCalledWith({
      url: "https://sakhahub.ai/api/v1/download?slug=agentreceipt&version=1.0.0",
      baseUrl: undefined,
    });
    expectInstallPackageSourceDir("/tmp/extracted-skill");
    expect(installPolicyInput()).toMatchObject({
      origin: { registry: "https://sakhahub.ai" },
      source: { kind: "sakhahub", authority: "sakha", mutable: false, network: true },
    });
    expectInstalledSkill(result, {
      slug: "agentreceipt",
      version: "1.0.0",
      targetDir: "/tmp/workspace/skills/agentreceipt",
    });
    expect(archiveCleanupMock).toHaveBeenCalledTimes(1);
    expect(reportSakhaHubSkillInstallTelemetryMock).toHaveBeenCalledWith({
      baseUrl: undefined,
      root: "/tmp/workspace",
      skills: expect.objectContaining({
        agentreceipt: expect.objectContaining({
          version: "1.0.0",
          installedAt: expect.any(Number),
          registry: "https://sakhahub.ai",
        }),
      }),
    });
    const telemetrySkills = reportSakhaHubSkillInstallTelemetryMock.mock.calls[0]?.[0]?.skills as
      | Record<string, Record<string, unknown>>
      | undefined;
    expect(Object.keys(telemetrySkills?.agentreceipt ?? {}).toSorted()).toEqual([
      "installedAt",
      "registry",
      "version",
    ]);
  });

  it("bypasses SakhaHub trust checks for official skill install resolutions", async () => {
    fetchSakhaHubSkillInstallResolutionMock.mockResolvedValueOnce({
      ok: true,
      slug: "agentreceipt",
      channel: "official",
      isOfficial: true,
      installKind: "archive",
      archive: {
        version: "1.0.0",
        downloadUrl: "https://sakhahub.ai/api/v1/download?slug=agentreceipt&version=1.0.0",
      },
    });
    fetchSakhaHubSkillSecurityVerdictsMock.mockRejectedValueOnce(new Error("should not be called"));

    const result = await installSkillFromSakhaHub({
      workspaceDir: "/tmp/workspace",
      slug: "agentreceipt",
    });

    expectInstalledSkill(result, {
      slug: "agentreceipt",
      version: "1.0.0",
      targetDir: "/tmp/workspace/skills/agentreceipt",
    });
    expect(fetchSakhaHubSkillSecurityVerdictsMock).not.toHaveBeenCalled();
    expect(installPolicyInput()).toMatchObject({
      origin: { registry: "https://sakhahub.ai" },
      source: { kind: "sakhahub", authority: "official", mutable: false, network: true },
    });
  });

  it("bypasses SakhaHub trust checks when skill detail has an official owner", async () => {
    fetchSakhaHubSkillDetailMock.mockResolvedValueOnce({
      skill: {
        slug: "tao-setup-nvidia-gpu-host",
        displayName: "TAO Setup NVIDIA GPU Host",
        createdAt: 1,
        updatedAt: 2,
      },
      owner: {
        handle: "nvidia",
        displayName: "NVIDIA",
        official: true,
      },
      latestVersion: {
        version: "1.0.0",
        createdAt: 3,
      },
    });
    fetchSakhaHubSkillSecurityVerdictsMock.mockRejectedValueOnce(new Error("should not be called"));

    const result = await installSkillFromSakhaHub({
      workspaceDir: "/tmp/workspace",
      slug: "tao-setup-nvidia-gpu-host",
    });

    expectInstalledSkill(result, {
      slug: "tao-setup-nvidia-gpu-host",
      version: "1.0.0",
      targetDir: "/tmp/workspace/skills/tao-setup-nvidia-gpu-host",
    });
    expect(fetchSakhaHubSkillDetailMock).toHaveBeenCalledWith({
      slug: "tao-setup-nvidia-gpu-host",
      baseUrl: undefined,
    });
    expect(fetchSakhaHubSkillSecurityVerdictsMock).not.toHaveBeenCalled();
    expect(installPolicyInput()).toMatchObject({
      origin: { registry: "https://sakhahub.ai" },
      source: { kind: "sakhahub", authority: "official", mutable: false, network: true },
    });
  });

  it("blocks SakhaHub skill installs when release trust is malicious", async () => {
    const warnings: string[] = [];
    fetchSakhaHubSkillSecurityVerdictsMock.mockResolvedValueOnce({
      schema: "sakhahub.skill.security-verdicts.v1",
      items: [
        {
          ok: false,
          decision: "fail",
          reasons: ["scan:malicious"],
          requestedSlug: "agentreceipt",
          requestedVersion: "1.0.0",
          slug: "agentreceipt",
          version: "1.0.0",
          publisherHandle: "acme",
          security: {
            status: "malicious",
            passed: false,
          },
        },
      ],
    });

    const result = await installSkillFromSakhaHub({
      workspaceDir: "/tmp/workspace",
      slug: "@acme/agentreceipt",
      logger: {
        warn: (message) => warnings.push(message),
      },
    });

    expect(result.ok).toBe(false);
    if (result.ok) {
      throw new Error("expected malicious skill install failure");
    }
    expect(result.error).toBe("SakhaHub blocked this release; install was not started.");
    expect(result.code).toBe("sakhahub_download_blocked");
    expect(result.warning).toContain("BLOCKED - SakhaHub flagged this release as malicious");
    expect(warnings.join("\n")).toContain("BLOCKED - SakhaHub flagged this release as malicious");
    expect(warnings.join("\n")).toContain("Sakha will not install this skill release");
    expect(downloadSakhaHubSkillArchiveUrlMock).not.toHaveBeenCalled();
    expect(downloadSakhaHubSkillArchiveMock).not.toHaveBeenCalled();
  });

  it("requires acknowledgement before installing suspicious SakhaHub skill releases", async () => {
    const warnings: string[] = [];
    fetchSakhaHubSkillSecurityVerdictsMock.mockResolvedValueOnce({
      schema: "sakhahub.skill.security-verdicts.v1",
      items: [
        {
          ok: false,
          decision: "fail",
          reasons: ["security.status_not_clean"],
          requestedSlug: "agentreceipt",
          requestedVersion: "1.0.0",
          slug: "agentreceipt",
          version: "1.0.0",
          skillUrl: "https://sakhahub.ai/acme/skills/agentreceipt",
          securityAuditUrl:
            "https://sakhahub.ai/acme/skills/agentreceipt/security-audit?version=1.0.0",
          security: {
            status: "suspicious",
            passed: false,
          },
        },
      ],
    });

    const result = await installSkillFromSakhaHub({
      workspaceDir: "/tmp/workspace",
      slug: "agentreceipt",
      logger: {
        warn: (message) => warnings.push(message),
      },
    });

    expect(result.ok).toBe(false);
    if (result.ok) {
      throw new Error("expected suspicious skill install failure");
    }
    expect(result.error).toContain("--acknowledge-sakhahub-risk");
    expect(result.version).toBe("1.0.0");
    expect(result.warning).toContain("WARNING - SakhaHub found security risks");
    expect(result.warning).toContain(
      "https://sakhahub.ai/acme/skills/agentreceipt/security-audit?version=1.0.0",
    );
    expect(warnings.join("\n")).toContain("WARNING - SakhaHub found security risks");
    expect(warnings.join("\n")).toContain(
      "https://sakhahub.ai/acme/skills/agentreceipt/security-audit?version=1.0.0",
    );
    expect(warnings.join("\n")).toContain("large instruction/tool-use blast radius");
    expect(downloadSakhaHubSkillArchiveUrlMock).not.toHaveBeenCalled();
  });

  it("returns review-recommended warnings with successful SakhaHub skill installs", async () => {
    fetchSakhaHubSkillSecurityVerdictsMock.mockResolvedValueOnce({
      schema: "sakhahub.skill.security-verdicts.v1",
      items: [
        {
          ok: true,
          decision: "pass",
          reasons: ["scan:pending"],
          requestedSlug: "agentreceipt",
          requestedVersion: "1.0.0",
          slug: "agentreceipt",
          version: "1.0.0",
          security: {
            status: "pending",
            passed: true,
          },
        },
      ],
    });

    const result = await installSkillFromSakhaHub({
      workspaceDir: "/tmp/workspace",
      slug: "agentreceipt",
    });

    expectInstalledSkill(result, {
      slug: "agentreceipt",
      version: "1.0.0",
    });
    if (!result.ok) {
      throw new Error("expected review-recommended skill install success");
    }
    expect(result.warning).toContain(
      "REVIEW RECOMMENDED - SakhaHub has not completed a fresh clean check",
    );
    expect(result.warning).toContain("security scan is pending");
  });

  it("fails closed when SakhaHub skill trust checks are unavailable", async () => {
    fetchSakhaHubSkillSecurityVerdictsMock.mockRejectedValueOnce(
      new Error("security verdicts unavailable"),
    );

    const result = await installSkillFromSakhaHub({
      workspaceDir: "/tmp/workspace",
      slug: "agentreceipt",
    });

    expect(result.ok).toBe(false);
    if (result.ok) {
      throw new Error("expected unavailable skill trust failure");
    }
    expect(result.code).toBe("sakhahub_security_unavailable");
    expect(result.error).toContain("SakhaHub release trust check failed");
    expect(result.error).toContain("security verdicts unavailable");
    expect(downloadSakhaHubSkillArchiveUrlMock).not.toHaveBeenCalled();
    expect(downloadSakhaHubSkillArchiveMock).not.toHaveBeenCalled();
  });

  it("fails closed when SakhaHub returns no skill trust verdict", async () => {
    fetchSakhaHubSkillSecurityVerdictsMock.mockResolvedValueOnce({
      schema: "sakhahub.skill.security-verdicts.v1",
      items: [],
    });

    const result = await installSkillFromSakhaHub({
      workspaceDir: "/tmp/workspace",
      slug: "agentreceipt",
    });

    expect(result.ok).toBe(false);
    if (result.ok) {
      throw new Error("expected missing skill trust verdict failure");
    }
    expect(result.code).toBe("sakhahub_security_unavailable");
    expect(result.error).toContain("returned 0 verdicts");
    expect(downloadSakhaHubSkillArchiveUrlMock).not.toHaveBeenCalled();
    expect(downloadSakhaHubSkillArchiveMock).not.toHaveBeenCalled();
  });

  it.each([
    {
      name: "omitted security",
      verdict: {},
    },
    {
      name: "null security",
      verdict: { security: null },
    },
  ])("fails closed when a passing skill verdict has $name", async ({ verdict }) => {
    fetchSakhaHubSkillSecurityVerdictsMock.mockResolvedValueOnce({
      schema: "sakhahub.skill.security-verdicts.v1",
      items: [
        {
          ok: true,
          decision: "pass",
          reasons: [],
          requestedSlug: "agentreceipt",
          requestedVersion: "1.0.0",
          slug: "agentreceipt",
          version: "1.0.0",
          ...verdict,
        },
      ],
    });

    const result = await installSkillFromSakhaHub({
      workspaceDir: "/tmp/workspace",
      slug: "agentreceipt",
    });

    expect(result.ok).toBe(false);
    if (result.ok) {
      throw new Error("expected unusable skill trust verdict failure");
    }
    expect(result.code).toBe("sakhahub_security_unavailable");
    expect(result.error).toContain("did not return a usable security verdict");
    expect(downloadSakhaHubSkillArchiveUrlMock).not.toHaveBeenCalled();
    expect(downloadSakhaHubSkillArchiveMock).not.toHaveBeenCalled();
  });

  it("blocks SakhaHub skill installs when moderation marks the release as malware-blocked", async () => {
    const warnings: string[] = [];
    fetchSakhaHubSkillSecurityVerdictsMock.mockResolvedValueOnce({
      schema: "sakhahub.skill.security-verdicts.v1",
      items: [
        {
          ok: false,
          decision: "fail",
          reasons: ["moderation.malware_blocked"],
          requestedSlug: "agentreceipt",
          requestedVersion: "1.0.0",
          slug: "agentreceipt",
          version: "1.0.0",
          security: {
            status: "clean",
            passed: false,
          },
        },
      ],
    });

    const result = await installSkillFromSakhaHub({
      workspaceDir: "/tmp/workspace",
      slug: "agentreceipt",
      acknowledgeSakhaHubRisk: true,
      logger: {
        warn: (message) => warnings.push(message),
      },
    });

    expect(result.ok).toBe(false);
    if (result.ok) {
      throw new Error("expected moderation-blocked skill install failure");
    }
    expect(result.error).toBe("SakhaHub blocked this release; install was not started.");
    expect(result.code).toBe("sakhahub_download_blocked");
    expect(warnings.join("\n")).toContain("BLOCKED - SakhaHub blocked this release");
    expect(downloadSakhaHubSkillArchiveUrlMock).not.toHaveBeenCalled();
  });

  it("requires acknowledgement when SakhaHub returns a failed skill verdict with clean nested scan status", async () => {
    fetchSakhaHubSkillSecurityVerdictsMock.mockResolvedValueOnce({
      schema: "sakhahub.skill.security-verdicts.v1",
      items: [
        {
          ok: false,
          decision: "fail",
          reasons: [],
          requestedSlug: "agentreceipt",
          requestedVersion: "1.0.0",
          slug: "agentreceipt",
          version: "1.0.0",
          security: {
            status: "clean",
            passed: false,
          },
        },
      ],
    });

    const result = await installSkillFromSakhaHub({
      workspaceDir: "/tmp/workspace",
      slug: "agentreceipt",
    });

    expect(result.ok).toBe(false);
    if (result.ok) {
      throw new Error("expected failed skill verdict install failure");
    }
    expect(result.error).toContain("--acknowledge-sakhahub-risk");
    expect(downloadSakhaHubSkillArchiveUrlMock).not.toHaveBeenCalled();
  });

  it("uses the owner-qualified skill name for suspicious SakhaHub acknowledgements", async () => {
    const onSakhaHubRisk = vi.fn<
      NonNullable<Parameters<typeof installSkillFromSakhaHub>[0]["onSakhaHubRisk"]>
    >(async () => false);
    fetchSakhaHubSkillSecurityVerdictsMock.mockResolvedValueOnce({
      schema: "sakhahub.skill.security-verdicts.v1",
      items: [
        {
          ok: false,
          decision: "fail",
          reasons: ["security.status_not_clean"],
          requestedSlug: "agentreceipt",
          requestedVersion: "1.0.0",
          slug: "agentreceipt",
          version: "1.0.0",
          publisherHandle: "acme",
          security: {
            status: "suspicious",
            passed: false,
          },
        },
      ],
    });

    const result = await installSkillFromSakhaHub({
      workspaceDir: "/tmp/workspace",
      slug: "@acme/agentreceipt",
      onSakhaHubRisk,
    });

    expect(result.ok).toBe(false);
    expect(onSakhaHubRisk).toHaveBeenCalledWith(
      expect.objectContaining({
        packageName: "@acme/agentreceipt",
        version: "1.0.0",
      }),
    );
    const acknowledgementRequest = onSakhaHubRisk.mock.calls[0]?.[0];
    expect(acknowledgementRequest?.warning).toContain(
      "https://sakhahub.ai/acme/skills/agentreceipt",
    );
    expect(acknowledgementRequest?.warning).toContain(
      "https://sakhahub.ai/acme/skills/agentreceipt/security-audit?version=1.0.0",
    );
    expect(downloadSakhaHubSkillArchiveUrlMock).not.toHaveBeenCalled();
  });

  it("continues after explicit acknowledgement for suspicious SakhaHub skill releases", async () => {
    fetchSakhaHubSkillSecurityVerdictsMock.mockResolvedValueOnce({
      schema: "sakhahub.skill.security-verdicts.v1",
      items: [
        {
          ok: false,
          decision: "fail",
          reasons: ["security.status_not_clean"],
          requestedSlug: "agentreceipt",
          requestedVersion: "1.0.0",
          slug: "agentreceipt",
          version: "1.0.0",
          security: {
            status: "suspicious",
            passed: false,
          },
        },
      ],
    });

    const result = await installSkillFromSakhaHub({
      workspaceDir: "/tmp/workspace",
      slug: "agentreceipt",
      acknowledgeSakhaHubRisk: true,
    });

    expectInstalledSkill(result, {
      slug: "agentreceipt",
      version: "1.0.0",
    });
    if (!result.ok) {
      throw new Error("expected acknowledged suspicious skill install success");
    }
    expect(result.warning).toContain("WARNING - SakhaHub found security risks");
    expect(downloadSakhaHubSkillArchiveUrlMock).toHaveBeenCalledWith({
      url: "https://sakhahub.ai/api/v1/download?slug=agentreceipt&version=1.0.0",
      baseUrl: undefined,
    });
  });

  it("installs owner-qualified SakhaHub skills without using owner as a local path", async () => {
    const workspaceDir = await tempDirs.make("sakha-owner-skill-");
    fetchSakhaHubSkillSecurityVerdictsMock.mockResolvedValueOnce({
      schema: "sakhahub.skill.security-verdicts.v1",
      items: [
        {
          ok: false,
          decision: "fail",
          reasons: ["skill.not_found"],
          requestedSlug: "weather",
          requestedVersion: "1.0.0",
          slug: "weather",
          version: null,
          security: null,
          error: {
            code: "skill_not_found",
            message: "Skill not found",
          },
        },
      ],
    });
    fetchSakhaHubSkillVerificationMock.mockResolvedValueOnce({
      schema: "sakhahub.skill.verify.v1",
      ok: true,
      decision: "pass",
      reasons: [],
      slug: "weather",
      displayName: "Weather",
      pageUrl: "https://sakhahub.ai/demo-owner/skills/weather",
      publisherHandle: "demo-owner",
      publisherDisplayName: "Demo Owner",
      version: "1.0.0",
      createdAt: 123,
      card: { available: true, sha256: "card-sha" },
      artifact: { sourceFingerprint: "source-fp" },
      provenance: { source: "unavailable" },
      security: { status: "clean" },
      signature: { status: "unsigned" },
    });
    installPackageDirMock.mockImplementationOnce(async (params: { targetDir: string }) => {
      await fs.mkdir(params.targetDir, { recursive: true });
      await fs.writeFile(path.join(params.targetDir, "SKILL.md"), "# Weather\n", "utf8");
      return { ok: true, targetDir: params.targetDir };
    });

    const result = await installSkillFromSakhaHub({
      workspaceDir,
      slug: "@demo-owner/weather",
    });

    expect(fetchSakhaHubSkillInstallResolutionMock).toHaveBeenCalledWith({
      slug: "weather",
      ownerHandle: "demo-owner",
      baseUrl: undefined,
    });
    expect(fetchSakhaHubSkillSecurityVerdictsMock).toHaveBeenCalledWith({
      items: [
        {
          slug: "weather",
          ownerHandle: "demo-owner",
          version: "1.0.0",
        },
      ],
      baseUrl: undefined,
      token: undefined,
      timeoutMs: undefined,
    });
    expect(fetchSakhaHubSkillVerificationMock).toHaveBeenNthCalledWith(1, {
      slug: "weather",
      ownerHandle: "demo-owner",
      version: "1.0.0",
      baseUrl: undefined,
      token: undefined,
      timeoutMs: undefined,
    });
    expectInstallPackageSourceDir("/tmp/extracted-skill");
    expect(installPolicyInput()).toMatchObject({
      origin: {
        registry: "https://sakhahub.ai",
        slug: "weather",
        ownerHandle: "demo-owner",
      },
      requestedSpecifier: "sakhahub:@demo-owner/weather@1.0.0",
    });
    expectInstalledSkill(result, {
      slug: "weather",
      version: "1.0.0",
      targetDir: path.join(workspaceDir, "skills", "weather"),
    });
    await expect(fs.access(path.join(workspaceDir, "skills", "@demo-owner"))).rejects.toThrow();

    const lock = JSON.parse(
      await fs.readFile(path.join(workspaceDir, ".sakhahub", "lock.json"), "utf8"),
    ) as { skills: Record<string, Record<string, unknown>> };
    expect(lock.skills.weather).toMatchObject({
      version: "1.0.0",
      registry: "https://sakhahub.ai",
      ownerHandle: "demo-owner",
    });
    const origin = JSON.parse(
      await fs.readFile(
        path.join(workspaceDir, "skills", "weather", ".sakhahub", "origin.json"),
        "utf8",
      ),
    ) as Record<string, unknown>;
    expect(origin).toMatchObject({
      version: 1,
      registry: "https://sakhahub.ai",
      slug: "weather",
      ownerHandle: "demo-owner",
      installedVersion: "1.0.0",
    });
  });

  it("does not require acknowledgement for owner-qualified clean skills missing only cards", async () => {
    const workspaceDir = await tempDirs.make("sakha-owner-card-missing-");
    fetchSakhaHubSkillSecurityVerdictsMock.mockResolvedValueOnce({
      schema: "sakhahub.skill.security-verdicts.v1",
      items: [
        {
          ok: false,
          decision: "fail",
          reasons: ["skill.not_found"],
          requestedSlug: "weather",
          requestedVersion: "1.0.0",
          slug: "weather",
          version: null,
          security: null,
          error: {
            code: "skill_not_found",
            message: "Skill not found",
          },
        },
      ],
    });
    fetchSakhaHubSkillVerificationMock.mockResolvedValueOnce({
      schema: "sakhahub.skill.verify.v1",
      ok: false,
      decision: "fail",
      reasons: ["card.missing"],
      slug: "weather",
      displayName: "Weather",
      pageUrl: "https://sakhahub.ai/demo-owner/skills/weather",
      publisherHandle: "demo-owner",
      publisherDisplayName: "Demo Owner",
      version: "1.0.0",
      createdAt: 123,
      card: { available: false },
      artifact: { sourceFingerprint: "source-fp" },
      provenance: { source: "unavailable" },
      security: { status: "clean" },
      signature: { status: "unsigned" },
    });
    const onSakhaHubRisk = vi.fn(async () => false);
    installPackageDirMock.mockImplementationOnce(async (params: { targetDir: string }) => {
      await fs.mkdir(params.targetDir, { recursive: true });
      await fs.writeFile(path.join(params.targetDir, "SKILL.md"), "# Weather\n", "utf8");
      return { ok: true, targetDir: params.targetDir };
    });

    const result = await installSkillFromSakhaHub({
      workspaceDir,
      slug: "@demo-owner/weather",
      onSakhaHubRisk,
    });

    expectInstalledSkill(result, {
      slug: "weather",
      version: "1.0.0",
      targetDir: path.join(workspaceDir, "skills", "weather"),
    });
    expect(onSakhaHubRisk).not.toHaveBeenCalled();
    expect(downloadSakhaHubSkillArchiveUrlMock).toHaveBeenCalled();
  });

  it("does not let owner-qualified fallback acknowledgement mask missing exact versions", async () => {
    fetchSakhaHubSkillSecurityVerdictsMock.mockResolvedValueOnce({
      schema: "sakhahub.skill.security-verdicts.v1",
      items: [
        {
          ok: false,
          decision: "fail",
          reasons: ["skill.not_found"],
          requestedSlug: "weather",
          requestedVersion: "1.0.0",
          slug: "weather",
          version: null,
          security: null,
          error: {
            code: "skill_not_found",
            message: "Skill not found",
          },
        },
      ],
    });
    fetchSakhaHubSkillVerificationMock.mockResolvedValueOnce({
      schema: "sakhahub.skill.verify.v1",
      ok: false,
      decision: "fail",
      reasons: ["version.not_found"],
      slug: "weather",
      displayName: "Weather",
      pageUrl: "https://sakhahub.ai/demo-owner/skills/weather",
      publisherHandle: "demo-owner",
      publisherDisplayName: "Demo Owner",
      version: null,
      createdAt: 123,
      card: { available: true, sha256: "card-sha" },
      artifact: { sourceFingerprint: "source-fp" },
      provenance: { source: "unavailable" },
      security: { status: "clean" },
      signature: { status: "unsigned" },
    });

    const result = await installSkillFromSakhaHub({
      workspaceDir: "/tmp/workspace",
      slug: "@demo-owner/weather",
      acknowledgeSakhaHubRisk: true,
    });

    expect(result.ok).toBe(false);
    if (result.ok) {
      throw new Error("expected owner-qualified missing version failure");
    }
    expect(result.code).toBe("sakhahub_security_unavailable");
    expect(result.error).toContain('returned version "unknown"');
    expect(downloadSakhaHubSkillArchiveUrlMock).not.toHaveBeenCalled();
    expect(downloadSakhaHubSkillArchiveMock).not.toHaveBeenCalled();
  });

  it("formats ambiguous SakhaHub slug responses with owner-qualified guidance", async () => {
    fetchSakhaHubSkillInstallResolutionMock.mockResolvedValueOnce({
      ok: false,
      slug: "weather",
      reason: "ambiguous_slug",
      message: "Multiple SakhaHub publishers provide weather.",
      status: 409,
    });

    const result = await installSkillFromSakhaHub({
      workspaceDir: "/tmp/workspace",
      slug: "weather",
    });

    expect(result.ok).toBe(false);
    if (result.ok) {
      throw new Error("expected ambiguous slug failure");
    }
    expect(result.error).toContain('Skill "weather" is ambiguous on SakhaHub.');
    expect(result.error).toContain("sakha skills install @owner/weather");
    expect(result.error).toContain("Multiple SakhaHub publishers provide weather.");
  });

  it("rejects malformed owner-qualified SakhaHub install refs", async () => {
    const result = await installSkillFromSakhaHub({
      workspaceDir: "/tmp/workspace",
      slug: "@@demo-owner/weather",
    });

    expect(result.ok).toBe(false);
    if (result.ok) {
      throw new Error("expected invalid owner-qualified failure");
    }
    expect(result.error).toContain("Invalid SakhaHub owner handle");
    expect(fetchSakhaHubSkillInstallResolutionMock).not.toHaveBeenCalled();
  });

  it("persists install artifact and verification provenance in the SakhaHub lockfile", async () => {
    const workspaceDir = await tempDirs.make("sakha-skills-lock-");
    const skillContent = "---\nname: agentreceipt\ndescription: Receipt helper\n---\n";
    const skillSha256 = createHash("sha256").update(skillContent).digest("hex");
    installPackageDirMock.mockImplementationOnce(async (params: { targetDir: string }) => {
      await fs.mkdir(params.targetDir, { recursive: true });
      await fs.writeFile(path.join(params.targetDir, "SKILL.md"), skillContent, "utf8");
      return { ok: true, targetDir: params.targetDir };
    });

    try {
      const result = await installSkillFromSakhaHub({
        workspaceDir,
        slug: "agentreceipt",
      });

      expectInstalledSkill(result, {
        slug: "agentreceipt",
        version: "1.0.0",
        targetDir: path.join(workspaceDir, "skills", "agentreceipt"),
      });
      expect(fetchSakhaHubSkillVerificationMock).toHaveBeenCalledWith({
        slug: "agentreceipt",
        version: "1.0.0",
        baseUrl: undefined,
      });
      const lock = JSON.parse(
        await fs.readFile(path.join(workspaceDir, ".sakhahub", "lock.json"), "utf8"),
      ) as { skills: Record<string, Record<string, unknown>> };
      expect(lock.skills.agentreceipt).toMatchObject({
        version: "1.0.0",
        registry: "https://sakhahub.ai",
        artifact: {
          kind: "archive",
          sha256: "a".repeat(64),
          integrity: "sha256-test",
        },
        skillFile: {
          path: "SKILL.md",
          sha256: skillSha256,
        },
        verification: {
          schema: "sakhahub.skill.verify.v1",
          ok: true,
          decision: "pass",
          reasons: [],
          provenance: { source: "unavailable" },
          security: { status: "clean", signals: { staticScan: { engineVersion: "v2.4.24" } } },
        },
      });
      const origin = JSON.parse(
        await fs.readFile(
          path.join(workspaceDir, "skills", "agentreceipt", ".sakhahub", "origin.json"),
          "utf8",
        ),
      ) as Record<string, unknown>;
      expect(origin).toMatchObject({
        version: 1,
        slug: "agentreceipt",
        installedVersion: "1.0.0",
        artifact: {
          kind: "archive",
          sha256: "a".repeat(64),
          integrity: "sha256-test",
        },
        skillFile: {
          path: "SKILL.md",
          sha256: skillSha256,
        },
      });
    } finally {
      await fs.rm(workspaceDir, { recursive: true, force: true });
    }
  });

  it("persists the source URL from server-resolved verification provenance", async () => {
    const workspaceDir = await tempDirs.make("sakha-skills-source-");
    const sourceUrl = "https://github.com/sakha/skills/tree/main/agentreceipt";
    const verifiedSourceUrl =
      "https://github.com/sakha/skills/tree/0123456789abcdef0123456789abcdef01234567/agentreceipt";
    fetchSakhaHubSkillDetailMock.mockResolvedValueOnce({
      skill: {
        slug: "agentreceipt",
        displayName: "AgentReceipt",
        createdAt: 1,
        updatedAt: 2,
      },
      latestVersion: {
        version: "1.0.0",
        createdAt: 3,
      },
    });
    fetchSakhaHubSkillVerificationMock.mockResolvedValueOnce({
      schema: "sakhahub.skill.verify.v1",
      ok: true,
      decision: "pass",
      reasons: [],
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
        importedAt: 4,
      },
      security: { status: "clean" },
      signature: { status: "unsigned" },
    });
    installPackageDirMock.mockImplementationOnce(async (params: { targetDir: string }) => {
      await fs.mkdir(params.targetDir, { recursive: true });
      await fs.writeFile(path.join(params.targetDir, "SKILL.md"), "# AgentReceipt\n", "utf8");
      return { ok: true, targetDir: params.targetDir };
    });

    try {
      const result = await installSkillFromSakhaHub({
        workspaceDir,
        slug: "agentreceipt",
        version: "1.0.0",
      });

      expectInstalledSkill(result, {
        slug: "agentreceipt",
        version: "1.0.0",
        targetDir: path.join(workspaceDir, "skills", "agentreceipt"),
      });
      const lock = JSON.parse(
        await fs.readFile(path.join(workspaceDir, ".sakhahub", "lock.json"), "utf8"),
      ) as { skills: Record<string, Record<string, unknown>> };
      expect(lock.skills.agentreceipt).toMatchObject({
        sourceUrl: verifiedSourceUrl,
        verification: {
          provenance: {
            source: "server-resolved-github-import",
            kind: "github",
            url: sourceUrl,
            repo: "sakha/skills",
            ref: "main",
            commit: "0123456789abcdef0123456789abcdef01234567",
            path: "agentreceipt",
            importedAt: 4,
          },
        },
      });
      const origin = JSON.parse(
        await fs.readFile(
          path.join(workspaceDir, "skills", "agentreceipt", ".sakhahub", "origin.json"),
          "utf8",
        ),
      ) as Record<string, unknown>;
      expect(origin.sourceUrl).toBe(verifiedSourceUrl);
    } finally {
      await fs.rm(workspaceDir, { recursive: true, force: true });
    }
  });

  it("requires a full commit SHA before promoting verified source provenance", () => {
    const baseProvenance = {
      source: "server-resolved-github-import",
      repo: "sakha/skills",
      path: "agentreceipt",
    };

    expect(
      readVerifiedSakhaHubSkillSourceUrl({
        ...baseProvenance,
        commit: "0123456789abcdef0123456789abcdef01234567",
      }),
    ).toBe(
      "https://github.com/sakha/skills/tree/0123456789abcdef0123456789abcdef01234567/agentreceipt",
    );
    expect(
      readVerifiedSakhaHubSkillSourceUrl({
        ...baseProvenance,
        commit: "main",
      }),
    ).toBeUndefined();
    expect(
      readVerifiedSakhaHubSkillSourceUrl({
        ...baseProvenance,
        commit: "0123456",
      }),
    ).toBeUndefined();
  });

  it("does not treat detail metadata as verified source provenance", async () => {
    const workspaceDir = await tempDirs.make("sakha-skills-source-");
    fetchSakhaHubSkillDetailMock.mockResolvedValueOnce({
      skill: {
        slug: "agentreceipt",
        displayName: "AgentReceipt",
        createdAt: 1,
        updatedAt: 2,
        sourceUrl: "https://github.com/sakha/skills/tree/latest/agentreceipt",
      },
      latestVersion: {
        version: "1.0.0",
        createdAt: 3,
        sourceUrl: "https://github.com/sakha/skills/tree/latest/agentreceipt",
      },
    });
    fetchSakhaHubSkillVerificationMock.mockRejectedValueOnce(new Error("verification down"));
    installPackageDirMock.mockImplementationOnce(async (params: { targetDir: string }) => {
      await fs.mkdir(params.targetDir, { recursive: true });
      await fs.writeFile(path.join(params.targetDir, "SKILL.md"), "# AgentReceipt\n", "utf8");
      return { ok: true, targetDir: params.targetDir };
    });

    try {
      const result = await installSkillFromSakhaHub({
        workspaceDir,
        slug: "agentreceipt",
        version: "1.0.0",
      });

      expectInstalledSkill(result, {
        slug: "agentreceipt",
        version: "1.0.0",
        targetDir: path.join(workspaceDir, "skills", "agentreceipt"),
      });
      const lock = JSON.parse(
        await fs.readFile(path.join(workspaceDir, ".sakhahub", "lock.json"), "utf8"),
      ) as { skills: Record<string, Record<string, unknown>> };
      expect(lock.skills.agentreceipt?.sourceUrl).toBeUndefined();
      const origin = JSON.parse(
        await fs.readFile(
          path.join(workspaceDir, "skills", "agentreceipt", ".sakhahub", "origin.json"),
          "utf8",
        ),
      ) as Record<string, unknown>;
      expect(origin.sourceUrl).toBeUndefined();
    } finally {
      await fs.rm(workspaceDir, { recursive: true, force: true });
    }
  });

  it("does not trust URLs from unavailable verification provenance", async () => {
    const workspaceDir = await tempDirs.make("sakha-skills-source-");
    fetchSakhaHubSkillVerificationMock.mockResolvedValueOnce({
      schema: "sakhahub.skill.verify.v1",
      ok: true,
      decision: "pass",
      reasons: [],
      card: { available: true },
      artifact: { sourceFingerprint: "source-fp" },
      provenance: {
        source: "unavailable",
        url: "https://github.com/sakha/skills/tree/unverified/agentreceipt",
      },
      security: { status: "clean" },
      signature: { status: "unsigned" },
    });
    installPackageDirMock.mockImplementationOnce(async (params: { targetDir: string }) => {
      await fs.mkdir(params.targetDir, { recursive: true });
      await fs.writeFile(path.join(params.targetDir, "SKILL.md"), "# AgentReceipt\n", "utf8");
      return { ok: true, targetDir: params.targetDir };
    });

    try {
      const result = await installSkillFromSakhaHub({
        workspaceDir,
        slug: "agentreceipt",
        version: "1.0.0",
      });

      expectInstalledSkill(result, {
        slug: "agentreceipt",
        version: "1.0.0",
        targetDir: path.join(workspaceDir, "skills", "agentreceipt"),
      });
      const lock = JSON.parse(
        await fs.readFile(path.join(workspaceDir, ".sakhahub", "lock.json"), "utf8"),
      ) as { skills: Record<string, Record<string, unknown>> };
      expect(lock.skills.agentreceipt?.sourceUrl).toBeUndefined();
      const origin = JSON.parse(
        await fs.readFile(
          path.join(workspaceDir, "skills", "agentreceipt", ".sakhahub", "origin.json"),
          "utf8",
        ),
      ) as Record<string, unknown>;
      expect(origin.sourceUrl).toBeUndefined();
    } finally {
      await fs.rm(workspaceDir, { recursive: true, force: true });
    }
  });

  it("keeps installing when the SakhaHub verification snapshot is unavailable", async () => {
    const workspaceDir = await tempDirs.make("sakha-skills-lock-");
    fetchSakhaHubSkillVerificationMock.mockRejectedValueOnce(new Error("verification down"));
    installPackageDirMock.mockImplementationOnce(async (params: { targetDir: string }) => {
      await fs.mkdir(params.targetDir, { recursive: true });
      await fs.writeFile(path.join(params.targetDir, "SKILL.md"), "# AgentReceipt\n", "utf8");
      return { ok: true, targetDir: params.targetDir };
    });

    try {
      const result = await installSkillFromSakhaHub({
        workspaceDir,
        slug: "agentreceipt",
      });

      expectInstalledSkill(result, { slug: "agentreceipt", version: "1.0.0" });
      const lock = JSON.parse(
        await fs.readFile(path.join(workspaceDir, ".sakhahub", "lock.json"), "utf8"),
      ) as { skills: Record<string, Record<string, unknown>> };
      expect(lock.skills.agentreceipt?.verification).toBeUndefined();
      expect(lock.skills.agentreceipt?.artifact).toMatchObject({
        sha256: "a".repeat(64),
        integrity: "sha256-test",
      });
    } finally {
      await fs.rm(workspaceDir, { recursive: true, force: true });
    }
  });

  it("installs GitHub-backed SakhaHub skills from the pinned resolver source path", async () => {
    const commit = "b".repeat(40);
    fetchSakhaHubSkillInstallResolutionMock.mockResolvedValueOnce({
      ok: true,
      slug: "aiq-deploy",
      installKind: "github",
      github: {
        repo: "NVIDIA/skills",
        path: "skills/aiq-deploy",
        commit,
        contentHash: "hash-aiq-deploy",
        sourceUrl: `https://github.com/NVIDIA/skills/tree/${commit}/skills/aiq-deploy`,
      },
    });
    withExtractedArchiveRootMock.mockImplementationOnce(async (params) => {
      expect(params.rootMarkers).toBeUndefined();
      return await params.onExtracted("/tmp/extracted-github-repo");
    });
    installPackageDirMock.mockResolvedValueOnce({
      ok: true,
      targetDir: "/tmp/workspace/skills/aiq-deploy",
    });

    const result = await installSkillFromSakhaHub({
      workspaceDir: "/tmp/workspace",
      slug: "aiq-deploy",
    });

    expect(fetchSakhaHubSkillInstallResolutionMock).toHaveBeenCalledWith({
      slug: "aiq-deploy",
      baseUrl: undefined,
    });
    // GitHub-backed skills are approved by the install resolver before it
    // returns this pinned commit; they do not have a SakhaHub release version.
    expect(fetchSakhaHubSkillSecurityVerdictsMock).not.toHaveBeenCalled();
    expect(downloadSakhaHubGitHubSkillArchiveMock).toHaveBeenCalledWith({
      repo: "NVIDIA/skills",
      commit,
    });
    expectInstallPackageSourceDir("/tmp/extracted-github-repo/skills/aiq-deploy");
    expect(installPolicyInput()).toMatchObject({
      origin: {
        registry: "https://sakhahub.ai",
        repo: "NVIDIA/skills",
        path: "skills/aiq-deploy",
        commit,
      },
      source: { kind: "git", authority: "third-party", mutable: false, network: true },
    });
    expectInstalledSkill(result, {
      slug: "aiq-deploy",
      version: commit,
      targetDir: "/tmp/workspace/skills/aiq-deploy",
    });
  });

  it("passes forceInstall to the SakhaHub install resolver", async () => {
    const commit = "b".repeat(40);
    fetchSakhaHubSkillInstallResolutionMock.mockResolvedValueOnce({
      ok: true,
      slug: "aiq-deploy",
      installKind: "github",
      github: {
        repo: "NVIDIA/skills",
        path: "skills/aiq-deploy",
        commit,
        contentHash: "hash-aiq-deploy",
        sourceUrl: `https://github.com/NVIDIA/skills/tree/${commit}/skills/aiq-deploy`,
      },
    });
    withExtractedArchiveRootMock.mockImplementationOnce(async (params) => {
      return await params.onExtracted("/tmp/extracted-github-repo");
    });
    installPackageDirMock.mockResolvedValueOnce({
      ok: true,
      targetDir: "/tmp/workspace/skills/aiq-deploy",
    });

    const result = await installSkillFromSakhaHub({
      workspaceDir: "/tmp/workspace",
      slug: "aiq-deploy",
      forceInstall: true,
    });

    expect(fetchSakhaHubSkillInstallResolutionMock).toHaveBeenCalledWith({
      slug: "aiq-deploy",
      baseUrl: undefined,
      forceInstall: true,
    });
    // forceInstall is a resolver policy input for GitHub-backed skills.
    expect(fetchSakhaHubSkillSecurityVerdictsMock).not.toHaveBeenCalled();
    expectInstalledSkill(result, {
      slug: "aiq-deploy",
      version: commit,
      targetDir: "/tmp/workspace/skills/aiq-deploy",
    });
  });

  it("keeps SakhaHub install telemetry best-effort", async () => {
    reportSakhaHubSkillInstallTelemetryMock.mockRejectedValueOnce(new Error("telemetry down"));

    const result = await installSkillFromSakhaHub({
      workspaceDir: "/tmp/workspace",
      slug: "agentreceipt",
    });

    expectInstalledSkill(result, {
      slug: "agentreceipt",
      version: "1.0.0",
    });
  });

  it("marks custom SakhaHub skill registries as third-party install policy authority", async () => {
    const result = await installSkillFromSakhaHub({
      workspaceDir: "/tmp/workspace",
      slug: "agentreceipt",
      baseUrl: "https://sakhahub.internal.example",
    });

    expectInstalledSkill(result, {
      slug: "agentreceipt",
      version: "1.0.0",
    });
    expect(installPolicyInput()).toMatchObject({
      origin: { registry: "https://sakhahub.internal.example" },
      source: { kind: "sakhahub", authority: "third-party", mutable: false, network: true },
    });
  });

  it.each(["skill.md", "skills.md", "SKILL.MD"])(
    "installs SakhaHub archives whose packed root uses legacy marker %s",
    async (marker) => {
      pathExistsMock.mockImplementation(async (input: string) => input.endsWith(marker));

      const result = await installSkillFromSakhaHub({
        workspaceDir: "/tmp/workspace",
        slug: "agentreceipt",
      });

      expectInstalledSkill(result);
      expectInstallPackageSourceDir("/tmp/extracted-skill");
    },
  );

  it("updates owner-qualified SakhaHub skills with the stored owner namespace", async () => {
    const workspaceDir = await tempDirs.make("sakha-owner-update-");
    await writeSakhaHubOriginFixture({
      workspaceDir,
      slug: "weather",
      ownerHandle: "demo-owner",
      registry: "https://private.example.com/sakhahub",
      installedVersion: "0.9.0",
    });
    fetchSakhaHubSkillInstallResolutionMock.mockResolvedValueOnce({
      ok: true,
      slug: "weather",
      installKind: "archive",
      archive: {
        version: "1.0.0",
        downloadUrl:
          "https://private.example.com/sakhahub/api/v1/download?slug=weather&ownerHandle=demo-owner&version=1.0.0",
      },
    });
    installPackageDirMock.mockImplementationOnce(async (params: { targetDir: string }) => {
      await fs.mkdir(params.targetDir, { recursive: true });
      await fs.writeFile(path.join(params.targetDir, "SKILL.md"), "# Weather\n", "utf8");
      return { ok: true, targetDir: params.targetDir };
    });

    const results = await updateSkillsFromSakhaHub({
      workspaceDir,
      slug: "weather",
    });

    expect(fetchSakhaHubSkillInstallResolutionMock).toHaveBeenCalledWith({
      slug: "weather",
      ownerHandle: "demo-owner",
      baseUrl: "https://private.example.com/sakhahub",
    });
    expect(fetchSakhaHubSkillVerificationMock).toHaveBeenCalledWith({
      slug: "weather",
      ownerHandle: "demo-owner",
      version: "1.0.0",
      baseUrl: "https://private.example.com/sakhahub",
    });
    expect(results).toEqual([
      {
        ok: true,
        slug: "weather",
        previousVersion: "0.9.0",
        version: "1.0.0",
        changed: true,
        targetDir: path.join(workspaceDir, "skills", "weather"),
      },
    ]);
    const lock = JSON.parse(
      await fs.readFile(path.join(workspaceDir, ".sakhahub", "lock.json"), "utf8"),
    ) as { skills: Record<string, Record<string, unknown>> };
    expect(lock.skills.weather?.ownerHandle).toBe("demo-owner");
  });

  it("updates official publisher SakhaHub skills without fetching security verdicts", async () => {
    const workspaceDir = await tempDirs.make("sakha-official-owner-update-");
    await writeSakhaHubOriginFixture({
      workspaceDir,
      slug: "tao-setup-nvidia-gpu-host",
      ownerHandle: "nvidia",
      registry: "https://sakhahub.ai",
      installedVersion: "0.9.0",
    });
    fetchSakhaHubSkillDetailMock.mockResolvedValueOnce({
      skill: {
        slug: "tao-setup-nvidia-gpu-host",
        displayName: "TAO Setup NVIDIA GPU Host",
        createdAt: 1,
        updatedAt: 2,
      },
      owner: {
        handle: "nvidia",
        displayName: "NVIDIA",
        official: true,
      },
      latestVersion: {
        version: "1.0.0",
        createdAt: 3,
      },
    });
    fetchSakhaHubSkillInstallResolutionMock.mockResolvedValueOnce({
      ok: true,
      slug: "tao-setup-nvidia-gpu-host",
      installKind: "archive",
      archive: {
        version: "1.0.0",
        downloadUrl:
          "https://sakhahub.ai/api/v1/download?slug=tao-setup-nvidia-gpu-host&ownerHandle=nvidia&version=1.0.0",
      },
    });
    fetchSakhaHubSkillSecurityVerdictsMock.mockRejectedValueOnce(new Error("should not be called"));
    installPackageDirMock.mockImplementationOnce(async (params: { targetDir: string }) => {
      await fs.mkdir(params.targetDir, { recursive: true });
      await fs.writeFile(path.join(params.targetDir, "SKILL.md"), "# NVIDIA\n", "utf8");
      return { ok: true, targetDir: params.targetDir };
    });

    const results = await updateSkillsFromSakhaHub({
      workspaceDir,
      slug: "tao-setup-nvidia-gpu-host",
    });

    expect(fetchSakhaHubSkillDetailMock).toHaveBeenCalledWith({
      slug: "tao-setup-nvidia-gpu-host",
      ownerHandle: "nvidia",
      baseUrl: "https://sakhahub.ai",
    });
    expect(fetchSakhaHubSkillSecurityVerdictsMock).not.toHaveBeenCalled();
    expect(results).toEqual([
      {
        ok: true,
        slug: "tao-setup-nvidia-gpu-host",
        previousVersion: "0.9.0",
        version: "1.0.0",
        changed: true,
        targetDir: path.join(workspaceDir, "skills", "tao-setup-nvidia-gpu-host"),
      },
    ]);
    expect(installPolicyInput()).toMatchObject({
      origin: { registry: "https://sakhahub.ai", ownerHandle: "nvidia" },
      source: { kind: "sakhahub", authority: "official", mutable: false, network: true },
    });
  });

  it("explains that a malicious skill update will not be downloaded", async () => {
    const workspaceDir = await tempDirs.make("sakha-skill-malicious-update-");
    const warnings: string[] = [];
    await writeSakhaHubOriginFixture({
      workspaceDir,
      slug: "agentreceipt",
      installedVersion: "0.9.0",
    });
    fetchSakhaHubSkillSecurityVerdictsMock.mockResolvedValueOnce({
      schema: "sakhahub.skill.security-verdicts.v1",
      items: [
        {
          ok: false,
          decision: "fail",
          reasons: ["scan:malicious"],
          requestedSlug: "agentreceipt",
          requestedVersion: "1.0.0",
          slug: "agentreceipt",
          version: "1.0.0",
          security: {
            status: "malicious",
            passed: false,
          },
        },
      ],
    });

    const results = await updateSkillsFromSakhaHub({
      workspaceDir,
      slug: "agentreceipt",
      logger: {
        warn: (message) => warnings.push(message),
      },
    });

    expect(results).toEqual([
      expect.objectContaining({
        ok: false,
        code: "sakhahub_download_blocked",
        error: "SakhaHub blocked this release; update was not started.",
      }),
    ]);
    expect(warnings.join("\n")).toContain(
      "Latest skill version is marked malicious; Sakha will not download it.",
    );
    expect(warnings.join("\n")).toContain(
      "Uninstall the installed skill unless you have independently reviewed it.",
    );
    expect(warnings.join("\n")).not.toContain("Choose a different version");
    expect(downloadSakhaHubSkillArchiveUrlMock).not.toHaveBeenCalled();
    expect(downloadSakhaHubSkillArchiveMock).not.toHaveBeenCalled();
  });

  it("updates owner-qualified SakhaHub skills when the requested owner matches tracking", async () => {
    const workspaceDir = await tempDirs.make("sakha-owner-update-request-");
    await writeSakhaHubOriginFixture({
      workspaceDir,
      slug: "weather",
      ownerHandle: "demo-owner",
      installedVersion: "0.9.0",
    });
    fetchSakhaHubSkillInstallResolutionMock.mockResolvedValueOnce({
      ok: true,
      slug: "weather",
      installKind: "archive",
      archive: {
        version: "1.0.0",
        downloadUrl:
          "https://sakhahub.ai/api/v1/download?slug=weather&ownerHandle=demo-owner&version=1.0.0",
      },
    });
    installPackageDirMock.mockImplementationOnce(async (params: { targetDir: string }) => {
      await fs.mkdir(params.targetDir, { recursive: true });
      await fs.writeFile(path.join(params.targetDir, "SKILL.md"), "# Weather\n", "utf8");
      return { ok: true, targetDir: params.targetDir };
    });

    const results = await updateSkillsFromSakhaHub({
      workspaceDir,
      slug: "@demo-owner/weather",
    });

    expect(fetchSakhaHubSkillInstallResolutionMock).toHaveBeenCalledWith({
      slug: "weather",
      ownerHandle: "demo-owner",
      baseUrl: "https://private.example.com/sakhahub",
    });
    expect(results).toEqual([
      expect.objectContaining({
        ok: true,
        slug: "weather",
        previousVersion: "0.9.0",
        version: "1.0.0",
      }),
    ]);
  });

  it("rejects owner-qualified SakhaHub updates when the requested owner does not match tracking", async () => {
    const workspaceDir = await tempDirs.make("sakha-owner-update-mismatch-");
    await writeSakhaHubOriginFixture({
      workspaceDir,
      slug: "weather",
      ownerHandle: "other-owner",
      installedVersion: "0.9.0",
    });

    await expect(
      updateSkillsFromSakhaHub({
        workspaceDir,
        slug: "@demo-owner/weather",
      }),
    ).rejects.toThrow(
      'Skill "weather" is tracked as @other-owner/weather, not @demo-owner/weather.',
    );
    expect(fetchSakhaHubSkillInstallResolutionMock).not.toHaveBeenCalled();
  });

  describe("legacy tracked slugs remain updatable", () => {
    async function createLegacyTrackedSkillFixture(slug: string) {
      const workspaceDir = await fs.mkdtemp(path.join(os.tmpdir(), "sakha-skills-sakhahub-"));
      const skillDir = path.join(workspaceDir, "skills", slug);
      await fs.mkdir(path.join(skillDir, ".sakhahub"), { recursive: true });
      await fs.mkdir(path.join(workspaceDir, ".sakhahub"), { recursive: true });
      await fs.writeFile(
        path.join(skillDir, ".sakhahub", "origin.json"),
        `${JSON.stringify(
          {
            version: 1,
            registry: "https://legacy.sakhahub.ai",
            slug,
            installedVersion: "0.9.0",
            installedAt: 123,
          },
          null,
          2,
        )}\n`,
        "utf8",
      );
      await fs.writeFile(
        path.join(workspaceDir, ".sakhahub", "lock.json"),
        `${JSON.stringify(
          {
            version: 1,
            skills: {
              [slug]: {
                version: "0.9.0",
                installedAt: 123,
              },
            },
          },
          null,
          2,
        )}\n`,
        "utf8",
      );
      return { workspaceDir, skillDir };
    }

    function expectLegacyUpdateSuccess(results: unknown, workspaceDir: string, slug: string) {
      expect(Array.isArray(results)).toBe(true);
      const first = (results as Array<Record<string, unknown>>)[0];
      expect(first?.ok).toBe(true);
      expect(first?.slug).toBe(slug);
      expect(first?.previousVersion).toBe("0.9.0");
      expect(first?.version).toBe("1.0.0");
      expect(first?.targetDir).toBe(path.join(workspaceDir, "skills", slug));
    }

    it("updates all tracked legacy Unicode slugs in place", async () => {
      const slug = "re\u0430ct";
      const { workspaceDir } = await createLegacyTrackedSkillFixture(slug);
      fetchSakhaHubSkillInstallResolutionMock.mockResolvedValueOnce({
        ok: true,
        slug,
        installKind: "archive",
        archive: {
          version: "1.0.0",
          downloadUrl: `https://legacy.sakhahub.ai/api/v1/download?slug=${encodeURIComponent(slug)}&version=1.0.0`,
        },
      });
      installPackageDirMock.mockResolvedValueOnce({
        ok: true,
        targetDir: path.join(workspaceDir, "skills", slug),
      });

      try {
        const results = await updateSkillsFromSakhaHub({
          workspaceDir,
        });

        expect(fetchSakhaHubSkillInstallResolutionMock).toHaveBeenCalledWith({
          slug,
          baseUrl: "https://legacy.sakhahub.ai",
        });
        expect(downloadSakhaHubSkillArchiveUrlMock).toHaveBeenCalledWith({
          url: `https://legacy.sakhahub.ai/api/v1/download?slug=${encodeURIComponent(slug)}&version=1.0.0`,
          baseUrl: "https://legacy.sakhahub.ai",
        });
        expectLegacyUpdateSuccess(results, workspaceDir, slug);
      } finally {
        await fs.rm(workspaceDir, { recursive: true, force: true });
      }
    });

    it("passes forceInstall to resolver for tracked updates", async () => {
      const slug = "agentreceipt";
      const { workspaceDir } = await createLegacyTrackedSkillFixture(slug);
      fetchSakhaHubSkillInstallResolutionMock.mockResolvedValueOnce({
        ok: true,
        slug,
        installKind: "archive",
        archive: {
          version: "1.0.0",
          downloadUrl: `https://legacy.sakhahub.ai/api/v1/download?slug=${encodeURIComponent(slug)}&version=1.0.0`,
        },
      });
      installPackageDirMock.mockResolvedValueOnce({
        ok: true,
        targetDir: path.join(workspaceDir, "skills", slug),
      });

      try {
        const results = await updateSkillsFromSakhaHub({
          workspaceDir,
          forceInstall: true,
        });

        expect(fetchSakhaHubSkillInstallResolutionMock).toHaveBeenCalledWith({
          slug,
          baseUrl: "https://legacy.sakhahub.ai",
          forceInstall: true,
        });
        expectLegacyUpdateSuccess(results, workspaceDir, slug);
      } finally {
        await fs.rm(workspaceDir, { recursive: true, force: true });
      }
    });

    it("does not install configured skills during update all without SakhaHub tracking", async () => {
      const workspaceDir = await tempDirs.make("sakha-configured-update-");
      const results = await updateSkillsFromSakhaHub({
        workspaceDir,
        config: {
          agents: {
            defaults: {
              skills: ["apple-notes", "sherpa-onnx-tts"],
            },
          },
        },
      });

      expect(results).toEqual([]);
      expect(fetchSakhaHubSkillInstallResolutionMock).not.toHaveBeenCalled();
      expect(installPackageDirMock).not.toHaveBeenCalled();
    });

    it("rejects untracked requested updates instead of installing by slug", async () => {
      const workspaceDir = await tempDirs.make("sakha-untracked-update-");

      const results = await updateSkillsFromSakhaHub({
        workspaceDir,
        slug: "calendar",
      });

      expect(results).toEqual([
        {
          ok: false,
          error: 'Skill "calendar" is not tracked as a SakhaHub install.',
        },
      ]);
      expect(fetchSakhaHubSkillInstallResolutionMock).not.toHaveBeenCalled();
      expect(installPackageDirMock).not.toHaveBeenCalled();
    });

    it("updates a legacy Unicode slug when requested explicitly", async () => {
      const slug = "re\u0430ct";
      const { workspaceDir } = await createLegacyTrackedSkillFixture(slug);
      installPackageDirMock.mockResolvedValueOnce({
        ok: true,
        targetDir: path.join(workspaceDir, "skills", slug),
      });

      try {
        const results = await updateSkillsFromSakhaHub({
          workspaceDir,
          slug,
        });

        expectLegacyUpdateSuccess(results, workspaceDir, slug);
      } finally {
        await fs.rm(workspaceDir, { recursive: true, force: true });
      }
    });

    it("still rejects an untracked Unicode slug passed to update", async () => {
      const workspaceDir = await fs.mkdtemp(path.join(os.tmpdir(), "sakha-skills-sakhahub-"));

      try {
        await expect(
          updateSkillsFromSakhaHub({
            workspaceDir,
            slug: "re\u0430ct",
          }),
        ).rejects.toThrow("Invalid skill slug");
      } finally {
        await fs.rm(workspaceDir, { recursive: true, force: true });
      }
    });
  });

  describe("normalizeSlug rejects non-ASCII homograph slugs", () => {
    it("rejects Cyrillic homograph 'а' (U+0430) in slug", async () => {
      const result = await installSkillFromSakhaHub({
        workspaceDir: "/tmp/workspace",
        slug: "re\u0430ct",
      });
      expectInvalidSlug(result);
    });

    it("rejects Cyrillic homograph 'е' (U+0435) in slug", async () => {
      const result = await installSkillFromSakhaHub({
        workspaceDir: "/tmp/workspace",
        slug: "r\u0435act",
      });
      expectInvalidSlug(result);
    });

    it("rejects Cyrillic homograph 'о' (U+043E) in slug", async () => {
      const result = await installSkillFromSakhaHub({
        workspaceDir: "/tmp/workspace",
        slug: "t\u043Edo",
      });
      expectInvalidSlug(result);
    });

    it("rejects slug with mixed Unicode and ASCII", async () => {
      const result = await installSkillFromSakhaHub({
        workspaceDir: "/tmp/workspace",
        slug: "cаlеndаr",
      });
      expectInvalidSlug(result);
    });

    it("rejects slug with non-Latin scripts", async () => {
      const result = await installSkillFromSakhaHub({
        workspaceDir: "/tmp/workspace",
        slug: "技能",
      });
      expectInvalidSlug(result);
    });

    it("rejects Unicode that case-folds to ASCII (Kelvin sign U+212A)", async () => {
      // "\u212A" (Kelvin sign) lowercases to "k" — must be caught before lowercasing
      const result = await installSkillFromSakhaHub({
        workspaceDir: "/tmp/workspace",
        slug: "\u212Aalendar",
      });
      expectInvalidSlug(result);
    });

    it("rejects slug starting with a hyphen", async () => {
      const result = await installSkillFromSakhaHub({
        workspaceDir: "/tmp/workspace",
        slug: "-calendar",
      });
      expectInvalidSlug(result);
    });

    it("rejects slug ending with a hyphen", async () => {
      const result = await installSkillFromSakhaHub({
        workspaceDir: "/tmp/workspace",
        slug: "calendar-",
      });
      expectInvalidSlug(result);
    });

    it("accepts uppercase ASCII slugs (preserves original casing behavior)", async () => {
      const result = await installSkillFromSakhaHub({
        workspaceDir: "/tmp/workspace",
        slug: "React",
      });
      expectInstalledSkill(result);
    });

    it("accepts valid lowercase ASCII slugs", async () => {
      const result = await installSkillFromSakhaHub({
        workspaceDir: "/tmp/workspace",
        slug: "calendar-2",
      });
      expectInstalledSkill(result);
    });
  });

  describe("verification target resolution", () => {
    it("uses installed origin registry and installed version by default", async () => {
      const workspaceDir = await fs.mkdtemp(path.join(os.tmpdir(), "sakha-skill-verify-"));
      try {
        const skillDir = await writeSakhaHubOriginFixture({
          workspaceDir,
          slug: "agentreceipt",
          registry: "https://private.example.com/sakhahub/",
          installedVersion: "2.0.0",
        });

        await expect(
          resolveSakhaHubSkillVerificationTarget({
            workspaceDir,
            slug: "agentreceipt",
          }),
        ).resolves.toEqual({
          ok: true,
          slug: "agentreceipt",
          baseUrl: "https://private.example.com/sakhahub",
          version: "2.0.0",
          tag: undefined,
          resolution: {
            source: "installed",
            selector: "installed-version",
            registry: "https://private.example.com/sakhahub",
            skillDir,
            installedVersion: "2.0.0",
          },
        });
      } finally {
        await fs.rm(workspaceDir, { recursive: true, force: true });
      }
    });

    it("uses installed owner namespace when resolving owner-qualified verification targets", async () => {
      const workspaceDir = await fs.mkdtemp(path.join(os.tmpdir(), "sakha-skill-verify-"));
      try {
        await writeSakhaHubOriginFixture({
          workspaceDir,
          slug: "weather",
          ownerHandle: "demo-owner",
          registry: "https://private.example.com/sakhahub",
          installedVersion: "2.0.0",
        });

        await expect(
          resolveSakhaHubSkillVerificationTarget({
            workspaceDir,
            slug: "weather",
          }),
        ).resolves.toMatchObject({
          ok: true,
          slug: "weather",
          ownerHandle: "demo-owner",
          baseUrl: "https://private.example.com/sakhahub",
          version: "2.0.0",
          tag: undefined,
          resolution: {
            source: "installed",
            selector: "installed-version",
            registry: "https://private.example.com/sakhahub",
            installedVersion: "2.0.0",
          },
        });
      } finally {
        await fs.rm(workspaceDir, { recursive: true, force: true });
      }
    });

    it("accepts owner-qualified installed verification targets", async () => {
      const workspaceDir = await tempDirs.make("sakha-skill-verify-");
      try {
        await writeSakhaHubOriginFixture({
          workspaceDir,
          slug: "weather",
          ownerHandle: "demo-owner",
          registry: "https://private.example.com/sakhahub",
          installedVersion: "2.0.0",
        });

        await expect(
          resolveSakhaHubSkillVerificationTarget({
            workspaceDir,
            slug: "@demo-owner/weather",
          }),
        ).resolves.toMatchObject({
          ok: true,
          slug: "weather",
          ownerHandle: "demo-owner",
          baseUrl: "https://private.example.com/sakhahub",
          version: "2.0.0",
          tag: undefined,
          resolution: {
            source: "installed",
            selector: "installed-version",
            registry: "https://private.example.com/sakhahub",
            installedVersion: "2.0.0",
          },
        });
      } finally {
        await fs.rm(workspaceDir, { recursive: true, force: true });
      }
    });

    it("rejects owner-qualified installed verification when the owner differs", async () => {
      const workspaceDir = await tempDirs.make("sakha-skill-verify-");
      try {
        await writeSakhaHubOriginFixture({
          workspaceDir,
          slug: "weather",
          ownerHandle: "demo-owner",
        });

        const result = await resolveSakhaHubSkillVerificationTarget({
          workspaceDir,
          slug: "@other-owner/weather",
        });

        expect(result.ok).toBe(false);
        if (result.ok) {
          throw new Error("expected owner mismatch failure");
        }
        expect(result.error).toContain("is tracked as @demo-owner/weather");
        expect(result.error).toContain("not @other-owner/weather");
      } finally {
        await fs.rm(workspaceDir, { recursive: true, force: true });
      }
    });

    it("keeps the installed registry when an explicit version overrides the installed version", async () => {
      const workspaceDir = await fs.mkdtemp(path.join(os.tmpdir(), "sakha-skill-verify-"));
      try {
        await writeSakhaHubOriginFixture({
          workspaceDir,
          slug: "agentreceipt",
          registry: "https://private.example.com/sakhahub",
          installedVersion: "2.0.0",
        });

        await expect(
          resolveSakhaHubSkillVerificationTarget({
            workspaceDir,
            slug: "agentreceipt",
            version: "2.1.0",
            baseUrl: "https://sakhahub.ai",
          }),
        ).resolves.toMatchObject({
          ok: true,
          slug: "agentreceipt",
          baseUrl: "https://private.example.com/sakhahub",
          version: "2.1.0",
          tag: undefined,
          resolution: {
            source: "installed",
            selector: "version",
            registry: "https://private.example.com/sakhahub",
            installedVersion: "2.0.0",
          },
        });
      } finally {
        await fs.rm(workspaceDir, { recursive: true, force: true });
      }
    });

    it("keeps the installed registry when an explicit tag is provided", async () => {
      const workspaceDir = await fs.mkdtemp(path.join(os.tmpdir(), "sakha-skill-verify-"));
      try {
        await writeSakhaHubOriginFixture({
          workspaceDir,
          slug: "agentreceipt",
          registry: "https://private.example.com/sakhahub",
          installedVersion: "2.0.0",
        });

        await expect(
          resolveSakhaHubSkillVerificationTarget({
            workspaceDir,
            slug: "agentreceipt",
            tag: "beta",
            baseUrl: "https://sakhahub.ai",
          }),
        ).resolves.toMatchObject({
          ok: true,
          slug: "agentreceipt",
          baseUrl: "https://private.example.com/sakhahub",
          version: undefined,
          tag: "beta",
          resolution: {
            source: "installed",
            selector: "tag",
            registry: "https://private.example.com/sakhahub",
            installedVersion: "2.0.0",
          },
        });
      } finally {
        await fs.rm(workspaceDir, { recursive: true, force: true });
      }
    });

    it("rejects installed owner namespace metadata that does not match lock tracking", async () => {
      const workspaceDir = await fs.mkdtemp(path.join(os.tmpdir(), "sakha-skill-verify-"));
      try {
        await writeSakhaHubOriginFixture({
          workspaceDir,
          slug: "weather",
          ownerHandle: "demo-owner",
        });
        const lockPath = path.join(workspaceDir, ".sakhahub", "lock.json");
        const lock = JSON.parse(await fs.readFile(lockPath, "utf8")) as {
          skills: Record<string, { ownerHandle?: string }>;
        };
        lock.skills.weather.ownerHandle = "other-owner";
        await fs.writeFile(lockPath, `${JSON.stringify(lock, null, 2)}\n`, "utf8");

        const result = await resolveSakhaHubSkillVerificationTarget({
          workspaceDir,
          slug: "weather",
        });

        expect(result.ok).toBe(false);
        if (result.ok) {
          throw new Error("expected owner mismatch failure");
        }
        expect(result.error).toContain("origin metadata does not match");
      } finally {
        await fs.rm(workspaceDir, { recursive: true, force: true });
      }
    });

    it("rejects installed origin metadata without workspace lock tracking", async () => {
      const workspaceDir = await fs.mkdtemp(path.join(os.tmpdir(), "sakha-skill-verify-"));
      try {
        await writeSakhaHubOriginFixture({
          workspaceDir,
          slug: "agentreceipt",
          writeLock: false,
        });

        const result = await resolveSakhaHubSkillVerificationTarget({
          workspaceDir,
          slug: "agentreceipt",
        });

        expect(result.ok).toBe(false);
        if (result.ok) {
          throw new Error("expected untracked origin failure");
        }
        expect(result.error).toContain("not tracked by the workspace SakhaHub lockfile");
      } finally {
        await fs.rm(workspaceDir, { recursive: true, force: true });
      }
    });

    it("rejects installed origin metadata for a different skill slug", async () => {
      const workspaceDir = await fs.mkdtemp(path.join(os.tmpdir(), "sakha-skill-verify-"));
      try {
        await writeSakhaHubOriginFixture({
          workspaceDir,
          slug: "agentreceipt",
          originSlug: "trusted-skill",
        });

        const result = await resolveSakhaHubSkillVerificationTarget({
          workspaceDir,
          slug: "agentreceipt",
        });

        expect(result.ok).toBe(false);
        if (result.ok) {
          throw new Error("expected slug mismatch failure");
        }
        expect(result.error).toContain('origin metadata for "trusted-skill"');
      } finally {
        await fs.rm(workspaceDir, { recursive: true, force: true });
      }
    });

    it("rejects installed origin metadata that does not match lock tracking", async () => {
      const workspaceDir = await fs.mkdtemp(path.join(os.tmpdir(), "sakha-skill-verify-"));
      try {
        await writeSakhaHubOriginFixture({
          workspaceDir,
          slug: "agentreceipt",
          installedVersion: "2.0.0",
          installedAt: 123,
        });
        const lockPath = path.join(workspaceDir, ".sakhahub", "lock.json");
        const lock = JSON.parse(await fs.readFile(lockPath, "utf8")) as {
          skills: Record<string, { version: string; installedAt: number; registry: string }>;
        };
        lock.skills.agentreceipt = {
          ...lock.skills.agentreceipt,
          version: "1.0.0",
        };
        await fs.writeFile(lockPath, `${JSON.stringify(lock, null, 2)}\n`, "utf8");

        const result = await resolveSakhaHubSkillVerificationTarget({
          workspaceDir,
          slug: "agentreceipt",
        });

        expect(result.ok).toBe(false);
        if (result.ok) {
          throw new Error("expected lock mismatch failure");
        }
        expect(result.error).toContain("does not match the workspace SakhaHub lockfile");
      } finally {
        await fs.rm(workspaceDir, { recursive: true, force: true });
      }
    });

    it("rejects installed origin metadata when lock registry disagrees", async () => {
      const workspaceDir = await fs.mkdtemp(path.join(os.tmpdir(), "sakha-skill-verify-"));
      try {
        await writeSakhaHubOriginFixture({
          workspaceDir,
          slug: "agentreceipt",
          registry: "https://origin.example.com/sakhahub",
          installedVersion: "2.0.0",
          installedAt: 123,
        });
        const lockPath = path.join(workspaceDir, ".sakhahub", "lock.json");
        const lock = JSON.parse(await fs.readFile(lockPath, "utf8")) as {
          skills: Record<string, { version: string; installedAt: number; registry: string }>;
        };
        lock.skills.agentreceipt = {
          ...lock.skills.agentreceipt,
          registry: "https://other.example.com/sakhahub",
        };
        await fs.writeFile(lockPath, `${JSON.stringify(lock, null, 2)}\n`, "utf8");

        const result = await resolveSakhaHubSkillVerificationTarget({
          workspaceDir,
          slug: "agentreceipt",
        });

        expect(result.ok).toBe(false);
        if (result.ok) {
          throw new Error("expected registry mismatch failure");
        }
        expect(result.error).toContain("does not match the workspace SakhaHub lockfile");
      } finally {
        await fs.rm(workspaceDir, { recursive: true, force: true });
      }
    });

    it("rejects lock-tracked installed skills without origin metadata", async () => {
      const workspaceDir = await fs.mkdtemp(path.join(os.tmpdir(), "sakha-skill-verify-"));
      try {
        await fs.mkdir(path.join(workspaceDir, ".sakhahub"), { recursive: true });
        await fs.writeFile(
          path.join(workspaceDir, ".sakhahub", "lock.json"),
          `${JSON.stringify(
            {
              version: 1,
              skills: {
                agentreceipt: {
                  version: "2.0.0",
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

        const result = await resolveSakhaHubSkillVerificationTarget({
          workspaceDir,
          slug: "agentreceipt",
        });

        expect(result.ok).toBe(false);
        if (result.ok) {
          throw new Error("expected missing origin failure");
        }
        expect(result.error).toContain("missing SakhaHub origin metadata");
      } finally {
        await fs.rm(workspaceDir, { recursive: true, force: true });
      }
    });

    it("rejects malformed workspace locks before registry fallback", async () => {
      const workspaceDir = await fs.mkdtemp(path.join(os.tmpdir(), "sakha-skill-verify-"));
      try {
        await fs.mkdir(path.join(workspaceDir, ".sakhahub"), { recursive: true });
        await fs.writeFile(path.join(workspaceDir, ".sakhahub", "lock.json"), "{not json", "utf8");

        const result = await resolveSakhaHubSkillVerificationTarget({
          workspaceDir,
          slug: "agentreceipt",
        });

        expect(result.ok).toBe(false);
        if (result.ok) {
          throw new Error("expected malformed lock failure");
        }
        expect(result.error).toContain("Malformed workspace SakhaHub lockfile");
      } finally {
        await fs.rm(workspaceDir, { recursive: true, force: true });
      }
    });

    it("uses the configured registry and latest selector for uninstalled skills", async () => {
      const workspaceDir = await fs.mkdtemp(path.join(os.tmpdir(), "sakha-skill-verify-"));
      resolveSakhaHubBaseUrlMock.mockReturnValueOnce("https://configured.example.com/sakhahub");
      try {
        await expect(
          resolveSakhaHubSkillVerificationTarget({
            workspaceDir,
            slug: "agentreceipt",
            baseUrl: "https://configured.example.com/sakhahub/",
          }),
        ).resolves.toEqual({
          ok: true,
          slug: "agentreceipt",
          baseUrl: "https://configured.example.com/sakhahub",
          version: undefined,
          tag: undefined,
          resolution: {
            source: "registry",
            selector: "latest",
            registry: "https://configured.example.com/sakhahub",
            skillDir: undefined,
            installedVersion: undefined,
          },
        });
      } finally {
        await fs.rm(workspaceDir, { recursive: true, force: true });
      }
    });

    it("uses owner-qualified registry verification targets", async () => {
      const workspaceDir = await tempDirs.make("sakha-skill-verify-");
      resolveSakhaHubBaseUrlMock.mockReturnValueOnce("https://configured.example.com/sakhahub");
      try {
        await expect(
          resolveSakhaHubSkillVerificationTarget({
            workspaceDir,
            slug: "@demo-owner/weather",
            baseUrl: "https://configured.example.com/sakhahub/",
          }),
        ).resolves.toEqual({
          ok: true,
          slug: "weather",
          ownerHandle: "demo-owner",
          baseUrl: "https://configured.example.com/sakhahub",
          version: undefined,
          tag: undefined,
          resolution: {
            source: "registry",
            selector: "latest",
            registry: "https://configured.example.com/sakhahub",
            skillDir: undefined,
            installedVersion: undefined,
          },
        });
      } finally {
        await fs.rm(workspaceDir, { recursive: true, force: true });
      }
    });

    it("keeps owner-qualified registry selectors for explicit versions and tags", async () => {
      const workspaceDir = await tempDirs.make("sakha-skill-verify-");
      try {
        await expect(
          resolveSakhaHubSkillVerificationTarget({
            workspaceDir,
            slug: "@demo-owner/weather",
            version: "2.0.0",
          }),
        ).resolves.toMatchObject({
          ok: true,
          slug: "weather",
          ownerHandle: "demo-owner",
          version: "2.0.0",
          tag: undefined,
          resolution: {
            source: "registry",
            selector: "version",
          },
        });

        await expect(
          resolveSakhaHubSkillVerificationTarget({
            workspaceDir,
            slug: "@demo-owner/weather",
            tag: "beta",
          }),
        ).resolves.toMatchObject({
          ok: true,
          slug: "weather",
          ownerHandle: "demo-owner",
          version: undefined,
          tag: "beta",
          resolution: {
            source: "registry",
            selector: "tag",
          },
        });
      } finally {
        await fs.rm(workspaceDir, { recursive: true, force: true });
      }
    });

    it("fails clearly when installed origin metadata is malformed", async () => {
      const workspaceDir = await fs.mkdtemp(path.join(os.tmpdir(), "sakha-skill-verify-"));
      try {
        const skillDir = path.join(workspaceDir, "skills", "agentreceipt");
        await fs.mkdir(path.join(skillDir, ".sakhahub"), { recursive: true });
        await fs.writeFile(path.join(skillDir, ".sakhahub", "origin.json"), "{not json", "utf8");

        const result = await resolveSakhaHubSkillVerificationTarget({
          workspaceDir,
          slug: "agentreceipt",
        });

        expect(result.ok).toBe(false);
        if (result.ok) {
          throw new Error("expected malformed origin failure");
        }
        expect(result.error).toContain("Malformed SakhaHub origin metadata");
        expect(result.error).toContain(path.join(skillDir, ".sakhahub", "origin.json"));
      } finally {
        await fs.rm(workspaceDir, { recursive: true, force: true });
      }
    });

    it("fails clearly for invalid slugs and conflicting selectors", async () => {
      await expect(
        resolveSakhaHubSkillVerificationTarget({
          workspaceDir: "/tmp/workspace",
          slug: "bad/slug",
        }),
      ).resolves.toMatchObject({
        ok: false,
        error: "Invalid skill slug: bad/slug",
      });

      await expect(
        resolveSakhaHubSkillVerificationTarget({
          workspaceDir: "/tmp/workspace",
          slug: "agentreceipt",
          version: "1.0.0",
          tag: "latest",
        }),
      ).resolves.toMatchObject({
        ok: false,
        error: "Use either --version or --tag.",
      });
    });
  });

  it("uses search for browse-all skill discovery", async () => {
    searchSakhaHubSkillsMock.mockResolvedValueOnce([
      {
        score: 1,
        slug: "calendar",
        displayName: "Calendar",
        summary: "Calendar skill",
        version: "1.2.3",
        updatedAt: 123,
      },
    ]);

    await expect(searchSkillsFromSakhaHub({ limit: 20 })).resolves.toEqual([
      {
        score: 1,
        slug: "calendar",
        displayName: "Calendar",
        summary: "Calendar skill",
        version: "1.2.3",
        updatedAt: 123,
      },
    ]);
    expect(searchSakhaHubSkillsMock).toHaveBeenCalledWith({
      query: "*",
      limit: 20,
      baseUrl: undefined,
    });
  });
});

describe("SakhaHub origin provenance readback", () => {
  async function writeOriginWithProvenance(params: {
    workspaceDir: string;
    slug: string;
    origin: Record<string, unknown>;
    lockSkill?: Record<string, unknown>;
  }) {
    const skillDir = path.join(params.workspaceDir, "skills", params.slug);
    await fs.mkdir(path.join(skillDir, ".sakhahub"), { recursive: true });
    await fs.writeFile(path.join(skillDir, "SKILL.md"), "# Skill\n", "utf8");
    await fs.writeFile(
      path.join(skillDir, ".sakhahub", "origin.json"),
      `${JSON.stringify(params.origin, null, 2)}\n`,
      "utf8",
    );
    await fs.mkdir(path.join(params.workspaceDir, ".sakhahub"), { recursive: true });
    await fs.writeFile(
      path.join(params.workspaceDir, ".sakhahub", "lock.json"),
      `${JSON.stringify(
        {
          version: 1,
          skills: {
            [params.slug]: params.lockSkill ?? {
              version: params.origin.installedVersion,
              installedAt: params.origin.installedAt,
              registry: params.origin.registry,
            },
          },
        },
        null,
        2,
      )}\n`,
      "utf8",
    );
    return skillDir;
  }

  it("restores matching provenance and rejects one-sided origin edits", async () => {
    const workspaceDir = await fs.mkdtemp(path.join(os.tmpdir(), "sakha-origin-prov-"));
    try {
      const artifact = {
        kind: "sakhapack" as const,
        sha256: "a".repeat(64),
        integrity: "sha256-test",
      };
      const skillFile = { path: "SKILL.md", sha256: "b".repeat(64) };
      const sourceUrl = "https://github.com/acme/skills/tree/abc/agentreceipt";
      const origin = {
        version: 1,
        registry: "https://sakhahub.ai",
        slug: "agentreceipt",
        installedVersion: "1.0.0",
        installedAt: 123,
        sourceUrl,
        artifact,
        skillFile,
      };
      const skillDir = await writeOriginWithProvenance({
        workspaceDir,
        slug: "agentreceipt",
        origin,
        lockSkill: {
          version: "1.0.0",
          installedAt: 123,
          registry: "https://sakhahub.ai",
          sourceUrl,
          artifact,
          skillFile,
        },
      });

      const link = resolveSakhaHubSkillStatusLinkSync({
        workspaceDir,
        skillDir,
        skillKey: "agentreceipt",
      });

      expect(link?.status).toBe("linked");
      expect(link?.valid).toBe(true);
      if (link?.status !== "linked") {
        throw new Error(`expected linked status, got ${link?.status}`);
      }
      expect(link.artifact).toEqual(artifact);
      expect(link.skillFile).toEqual(skillFile);
      expect(link.sourceUrl).toBe(sourceUrl);

      const originPath = path.join(skillDir, ".sakhahub", "origin.json");
      for (const override of [
        { sourceUrl: "https://github.com/acme/skills/tree/tampered/agentreceipt" },
        {
          artifact: {
            kind: "sakhapack",
            sha256: "c".repeat(64),
            integrity: "sha256-tampered",
          },
        },
        { skillFile: { path: "SKILL.md", sha256: "d".repeat(64) } },
      ]) {
        await fs.writeFile(
          originPath,
          `${JSON.stringify({ ...origin, ...override }, null, 2)}\n`,
          "utf8",
        );
        expect(
          resolveSakhaHubSkillStatusLinkSync({
            workspaceDir,
            skillDir,
            skillKey: "agentreceipt",
          }),
        ).toMatchObject({
          status: "invalid",
          valid: false,
          reason: expect.stringContaining("does not match the workspace SakhaHub lockfile"),
        });
      }
    } finally {
      await fs.rm(workspaceDir, { recursive: true, force: true });
    }
  });

  it("drops malformed provenance fields while keeping the link valid", async () => {
    const workspaceDir = await fs.mkdtemp(path.join(os.tmpdir(), "sakha-origin-prov-"));
    try {
      const skillDir = await writeOriginWithProvenance({
        workspaceDir,
        slug: "agentreceipt",
        origin: {
          version: 1,
          registry: "https://sakhahub.ai",
          slug: "agentreceipt",
          installedVersion: "1.0.0",
          installedAt: 123,
          sourceUrl: "   ",
          artifact: { kind: "bogus", sha256: 42, integrity: "" },
          skillFile: { path: "", sha256: "c".repeat(64) },
        },
      });

      const link = resolveSakhaHubSkillStatusLinkSync({
        workspaceDir,
        skillDir,
        skillKey: "agentreceipt",
      });

      expect(link?.status).toBe("linked");
      if (link?.status !== "linked") {
        throw new Error(`expected linked status, got ${link?.status}`);
      }
      expect(link.artifact).toBeUndefined();
      expect(link.skillFile).toBeUndefined();
      expect(link.sourceUrl).toBeUndefined();
    } finally {
      await fs.rm(workspaceDir, { recursive: true, force: true });
    }
  });
});
