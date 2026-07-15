/** Verifies SakhaHub plugin spec parsing and install metadata handling. */
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import JSZip from "jszip";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createZipCentralDirectoryArchive } from "../test-utils/zip-central-directory-fixture.js";

const parseSakhaHubPluginSpecMock = vi.fn();
const fetchSakhaHubPackageDetailMock = vi.fn();
const fetchSakhaHubPackageArtifactMock = vi.fn();
const fetchSakhaHubPackageSecurityMock = vi.fn();
const fetchSakhaHubPackageVersionMock = vi.fn();
const downloadSakhaHubPackageArchiveMock = vi.fn();
const archiveCleanupMock = vi.fn();
const resolveLatestVersionFromPackageMock = vi.fn();
const resolveCompatibilityHostVersionMock = vi.fn();
const installPluginFromArchiveMock = vi.fn();

vi.mock("../infra/sakhahub.js", async () => {
  const actual =
    await vi.importActual<typeof import("../infra/sakhahub.js")>("../infra/sakhahub.js");
  return {
    ...actual,
    parseSakhaHubPluginSpec: (...args: unknown[]) => parseSakhaHubPluginSpecMock(...args),
    fetchSakhaHubPackageDetail: (...args: unknown[]) => fetchSakhaHubPackageDetailMock(...args),
    fetchSakhaHubPackageArtifact: (...args: unknown[]) => fetchSakhaHubPackageArtifactMock(...args),
    fetchSakhaHubPackageSecurity: (...args: unknown[]) => fetchSakhaHubPackageSecurityMock(...args),
    fetchSakhaHubPackageVersion: (...args: unknown[]) => fetchSakhaHubPackageVersionMock(...args),
    downloadSakhaHubPackageArchive: (...args: unknown[]) =>
      downloadSakhaHubPackageArchiveMock(...args),
    resolveLatestVersionFromPackage: (...args: unknown[]) =>
      resolveLatestVersionFromPackageMock(...args),
  };
});

vi.mock("../version.js", () => ({
  resolveCompatibilityHostVersion: (...args: unknown[]) =>
    resolveCompatibilityHostVersionMock(...args),
}));

vi.mock("./install.js", () => ({
  installPluginFromArchive: (...args: unknown[]) => installPluginFromArchiveMock(...args),
}));

vi.mock("../infra/archive.js", async () => {
  const actual = await vi.importActual<typeof import("../infra/archive.js")>("../infra/archive.js");
  return {
    ...actual,
    DEFAULT_MAX_ENTRIES: 50_000,
    DEFAULT_MAX_EXTRACTED_BYTES: 512 * 1024 * 1024,
    DEFAULT_MAX_ENTRY_BYTES: 256 * 1024 * 1024,
  };
});

const { SakhaHubRequestError } = await import("../infra/sakhahub.js");
type SakhaHubResolvedArtifact = import("../infra/sakhahub.js").SakhaHubResolvedArtifact;
type SakhaHubRiskAcknowledgementRequest =
  import("./sakhahub.js").SakhaHubRiskAcknowledgementRequest;
const { SAKHAHUB_INSTALL_ERROR_CODE, formatSakhaHubSpecifier, installPluginFromSakhaHub } =
  await import("./sakhahub.js");

const DEMO_ARCHIVE_INTEGRITY = "sha256-qerEjGEpvES2+Tyan0j2xwDRkbcnmh4ZFfKN9vWbsa8=";
const DEMO_ARCHIVE_SHA256 = "a9eac48c6129bc44b6f93c9a9f48f6c700d191b7279a1e1915f28df6f59bb1af";
const DEMO_SAKHAPACK_SHA256 = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const DEMO_SAKHAPACK_INTEGRITY = `sha256-${Buffer.from(DEMO_SAKHAPACK_SHA256, "hex").toString(
  "base64",
)}`;
const tempDirs: string[] = [];

function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

async function createSakhaHubArchive(entries: Record<string, string>) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "sakha-sakhahub-archive-"));
  tempDirs.push(dir);
  const archivePath = path.join(dir, "archive.zip");
  const zip = new JSZip();
  for (const [filePath, contents] of Object.entries(entries)) {
    zip.file(filePath, contents);
  }
  const archiveBytes = await zip.generateAsync({ type: "nodebuffer" });
  await fs.writeFile(archivePath, archiveBytes);
  return {
    archivePath,
    integrity: `sha256-${createHash("sha256").update(archiveBytes).digest("base64")}`,
  };
}

async function expectSakhaHubInstallError(params: {
  setup?: () => void;
  spec: string;
  expected: {
    ok: false;
    code: (typeof SAKHAHUB_INSTALL_ERROR_CODE)[keyof typeof SAKHAHUB_INSTALL_ERROR_CODE];
    error: string;
  };
}) {
  params.setup?.();
  const result = await installPluginFromSakhaHub({ spec: params.spec });
  const failure = expectInstallFailure(result);
  expect(failure.code).toBe(params.expected.code);
  expect(failure.error).toBe(params.expected.error);
}

function createLoggerSpies() {
  return {
    info: vi.fn(),
    warn: vi.fn(),
  };
}

function mockCommunitySakhaHubPackageDetail() {
  fetchSakhaHubPackageDetailMock.mockResolvedValue({
    package: {
      name: "demo",
      displayName: "Demo",
      family: "code-plugin",
      channel: "community",
      isOfficial: false,
      createdAt: 0,
      updatedAt: 0,
      compatibility: {
        pluginApiRange: ">=2026.3.22",
        minGatewayVersion: "2026.3.0",
      },
    },
  });
}

function expectSakhaHubInstallFlow(params: {
  baseUrl: string;
  version: string;
  archivePath: string;
  expectSecurityCall?: boolean;
}) {
  expect(packageDetailCall().name).toBe("demo");
  expect(packageDetailCall().baseUrl).toBe(params.baseUrl);
  expect(packageVersionCall().name).toBe("demo");
  expect(packageVersionCall().version).toBe(params.version);
  expect(packageArtifactCall().name).toBe("demo");
  expect(packageArtifactCall().version).toBe(params.version);
  if (params.expectSecurityCall ?? true) {
    expect(packageSecurityCall().name).toBe("demo");
    expect(packageSecurityCall().version).toBe(params.version);
  } else {
    expect(fetchSakhaHubPackageSecurityMock).not.toHaveBeenCalled();
  }
  expect(archiveInstallCall().archivePath).toBe(params.archivePath);
}

function expectSuccessfulSakhaHubInstall(
  result: unknown,
  expected: { sakhahubChannel?: string } = {},
) {
  const success = expectInstallSuccess(result);
  expect(success.pluginId).toBe("demo");
  expect(success.version).toBe("2026.3.22");
  expect(success.sakhahub?.source).toBe("sakhahub");
  expect(success.sakhahub?.sakhahubPackage).toBe("demo");
  expect(success.sakhahub?.sakhahubFamily).toBe("code-plugin");
  expect(success.sakhahub?.sakhahubChannel).toBe(expected.sakhahubChannel ?? "official");
  expect(success.sakhahub?.integrity).toBe(DEMO_ARCHIVE_INTEGRITY);
}

type MockWithCalls = {
  mock: {
    calls: readonly (readonly unknown[])[];
  };
};

type PackageLookupCall = {
  artifact?: string;
  baseUrl?: string;
  name?: string;
  version?: string;
};

type ArchiveInstallCall = {
  archivePath?: string;
  dangerouslyForceUnsafeInstall?: boolean;
  installPolicyRequest?: {
    kind?: string;
    requestedSpecifier?: string;
    source?: { kind?: string; authority?: string; mutable?: boolean; network?: boolean };
  };
  trustedSourceLinkedOfficialInstall?: boolean;
};

type InstallSuccess = {
  sakhahub?: Record<string, unknown>;
  ok: true;
  packageName?: string;
  pluginId?: string;
  version?: string;
  warning?: string;
};

type InstallFailure = {
  code?: string;
  error: string;
  ok: false;
  version?: string;
  warning?: string;
};

function mockCallArg(mock: MockWithCalls, callIndex = 0, argIndex = 0): unknown {
  const call = mock.mock.calls[callIndex];
  if (!call) {
    throw new Error(`Expected mock call ${callIndex}`);
  }
  if (call.length <= argIndex) {
    throw new Error(`Expected mock call ${callIndex} argument ${argIndex}`);
  }
  return call[argIndex];
}

function packageDetailCall(callIndex = 0): PackageLookupCall {
  return mockCallArg(fetchSakhaHubPackageDetailMock, callIndex) as PackageLookupCall;
}

function packageVersionCall(callIndex = 0): PackageLookupCall {
  return mockCallArg(fetchSakhaHubPackageVersionMock, callIndex) as PackageLookupCall;
}

function packageArtifactCall(callIndex = 0): PackageLookupCall {
  return mockCallArg(fetchSakhaHubPackageArtifactMock, callIndex) as PackageLookupCall;
}

function packageSecurityCall(callIndex = 0): PackageLookupCall {
  return mockCallArg(fetchSakhaHubPackageSecurityMock, callIndex) as PackageLookupCall;
}

function archiveDownloadCall(callIndex = 0): PackageLookupCall {
  return mockCallArg(downloadSakhaHubPackageArchiveMock, callIndex) as PackageLookupCall;
}

function archiveInstallCall(callIndex = 0): ArchiveInstallCall {
  return mockCallArg(installPluginFromArchiveMock, callIndex) as ArchiveInstallCall;
}

function expectInstallSuccess(result: unknown): InstallSuccess {
  expect((result as { ok?: unknown }).ok).toBe(true);
  return result as InstallSuccess;
}

function expectInstallFailure(result: unknown): InstallFailure {
  expect((result as { ok?: unknown }).ok).toBe(false);
  return result as InstallFailure;
}

function expectInstallFailureFields(
  result: unknown,
  code: (typeof SAKHAHUB_INSTALL_ERROR_CODE)[keyof typeof SAKHAHUB_INSTALL_ERROR_CODE],
  error: string,
) {
  const failure = expectInstallFailure(result);
  expect(failure.code).toBe(code);
  expect(failure.error).toBe(error);
}

describe("installPluginFromSakhaHub", () => {
  afterEach(async () => {
    await Promise.all(
      tempDirs.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true })),
    );
  });

  beforeEach(() => {
    parseSakhaHubPluginSpecMock.mockReset();
    fetchSakhaHubPackageDetailMock.mockReset();
    fetchSakhaHubPackageArtifactMock.mockReset();
    fetchSakhaHubPackageSecurityMock.mockReset();
    fetchSakhaHubPackageVersionMock.mockReset();
    downloadSakhaHubPackageArchiveMock.mockReset();
    archiveCleanupMock.mockReset();
    resolveLatestVersionFromPackageMock.mockReset();
    resolveCompatibilityHostVersionMock.mockReset();
    installPluginFromArchiveMock.mockReset();

    parseSakhaHubPluginSpecMock.mockReturnValue({ name: "demo" });
    fetchSakhaHubPackageDetailMock.mockResolvedValue({
      package: {
        name: "demo",
        displayName: "Demo",
        family: "code-plugin",
        channel: "official",
        isOfficial: true,
        createdAt: 0,
        updatedAt: 0,
        compatibility: {
          pluginApiRange: ">=2026.3.22",
          minGatewayVersion: "2026.3.0",
        },
      },
    });
    resolveLatestVersionFromPackageMock.mockReturnValue("2026.3.22");
    fetchSakhaHubPackageVersionMock.mockResolvedValue({
      version: {
        version: "2026.3.22",
        createdAt: 0,
        changelog: "",
        sha256hash: "a9eac48c6129bc44b6f93c9a9f48f6c700d191b7279a1e1915f28df6f59bb1af",
        compatibility: {
          pluginApiRange: ">=2026.3.22",
          minGatewayVersion: "2026.3.0",
        },
      },
    });
    fetchSakhaHubPackageArtifactMock.mockImplementation((params) =>
      fetchSakhaHubPackageVersionMock(params),
    );
    fetchSakhaHubPackageSecurityMock.mockImplementation(
      (params: { name?: string; version?: string }) =>
        Promise.resolve({
          package: {
            name: params.name ?? "demo",
            displayName: "Demo",
            family: "code-plugin",
          },
          release: {
            version: params.version ?? "2026.3.22",
          },
          trust: {
            scanStatus: "clean",
            moderationState: null,
            blockedFromDownload: false,
            reasons: [],
            pending: false,
            stale: false,
          },
        }),
    );
    downloadSakhaHubPackageArchiveMock.mockResolvedValue({
      archivePath: "/tmp/sakhahub-demo/archive.zip",
      integrity: DEMO_ARCHIVE_INTEGRITY,
      cleanup: archiveCleanupMock,
    });
    archiveCleanupMock.mockResolvedValue(undefined);
    resolveCompatibilityHostVersionMock.mockReturnValue("2026.3.22");
    installPluginFromArchiveMock.mockResolvedValue({
      ok: true,
      pluginId: "demo",
      targetDir: "/tmp/sakha/plugins/demo",
      version: "2026.3.22",
    });
  });

  it("formats sakhahub specifiers", () => {
    expect(formatSakhaHubSpecifier({ name: "demo" })).toBe("sakhahub:demo");
    expect(formatSakhaHubSpecifier({ name: "demo", version: "1.2.3" })).toBe("sakhahub:demo@1.2.3");
  });

  it("installs a SakhaHub plugin through the archive installer", async () => {
    const logger = createLoggerSpies();
    const result = await installPluginFromSakhaHub({
      spec: "sakhahub:demo",
      baseUrl: "https://sakhahub.ai",
      logger,
    });

    expectSakhaHubInstallFlow({
      baseUrl: "https://sakhahub.ai",
      version: "2026.3.22",
      archivePath: "/tmp/sakhahub-demo/archive.zip",
      expectSecurityCall: false,
    });
    expectSuccessfulSakhaHubInstall(result);
    expect(archiveInstallCall().installPolicyRequest).toEqual({
      kind: "plugin-archive",
      requestedSpecifier: "sakhahub:demo",
      source: { kind: "sakhahub", authority: "official", mutable: false, network: true },
    });
    expect(archiveInstallCall().trustedSourceLinkedOfficialInstall).toBe(true);
    expect(logger.info).toHaveBeenCalledWith(expect.stringContaining("Package   demo@2026.3.22"));
    expect(logger.info).toHaveBeenCalledWith(expect.stringContaining("Type      plugin"));
    expect(logger.info).toHaveBeenCalledWith(
      expect.stringContaining("Requires  pluginApi >=2026.3.22"),
    );
    expect(logger.info).toHaveBeenCalledWith(
      expect.stringContaining("SakhaHub  https://sakhahub.ai/plugins/demo"),
    );
    expect(logger.warn).not.toHaveBeenCalled();
    expect(archiveCleanupMock).toHaveBeenCalledTimes(1);
  });

  it("marks custom SakhaHub registries as third-party install policy authority", async () => {
    const result = await installPluginFromSakhaHub({
      spec: "sakhahub:demo",
      baseUrl: "https://sakhahub.internal.example",
    });

    expectSakhaHubInstallFlow({
      baseUrl: "https://sakhahub.internal.example",
      version: "2026.3.22",
      archivePath: "/tmp/sakhahub-demo/archive.zip",
    });
    expectSuccessfulSakhaHubInstall(result);
    expect(archiveInstallCall().installPolicyRequest).toMatchObject({
      kind: "plugin-archive",
      requestedSpecifier: "sakhahub:demo",
      source: { kind: "sakhahub", authority: "third-party", mutable: false, network: true },
    });
  });

  it("does not warn just because a SakhaHub package is community channel", async () => {
    fetchSakhaHubPackageDetailMock.mockResolvedValueOnce({
      package: {
        name: "demo",
        displayName: "Demo",
        family: "code-plugin",
        channel: "community",
        isOfficial: false,
        createdAt: 0,
        updatedAt: 0,
        compatibility: {
          pluginApiRange: ">=2026.3.22",
          minGatewayVersion: "2026.3.0",
        },
      },
    });
    const logger = { ...createLoggerSpies(), terminalLinks: true };

    const result = await installPluginFromSakhaHub({
      spec: "sakhahub:demo",
      baseUrl: "https://sakhahub.ai",
      logger,
    });

    const success = expectInstallSuccess(result);
    expect(success.pluginId).toBe("demo");
    expect(success.sakhahub?.sakhahubChannel).toBe("community");
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it("sanitizes the SakhaHub package summary link before logging", async () => {
    const logger = createLoggerSpies();

    await installPluginFromSakhaHub({
      spec: "sakhahub:demo",
      baseUrl: "https://sakhahub.ai/\u001b]8;;https://evil.example\u0007\ninjected",
      logger,
    });

    const summary = logger.info.mock.calls.map(([message]) => message).join("\n");
    expect(summary).toContain("SakhaHub");
    expect(summary).not.toContain("\u001b");
    expect(summary).not.toContain("\u0007");
    expect(summary).not.toContain("https://sakhahub.ai/\ninjected");
    expect(summary).toContain("https://sakhahub.ai/\\ninjected/plugins/demo");
  });

  it("blocks malicious SakhaHub releases even when risk is acknowledged", async () => {
    mockCommunitySakhaHubPackageDetail();
    fetchSakhaHubPackageSecurityMock.mockResolvedValueOnce({
      package: {
        name: "demo",
        displayName: "Demo",
        family: "code-plugin",
      },
      release: {
        version: "2026.3.22",
      },
      trust: {
        scanStatus: "malicious",
        moderationState: "quarantined",
        blockedFromDownload: true,
        reasons: ["manual_moderation"],
        pending: false,
        stale: false,
      },
    });
    const logger = { ...createLoggerSpies(), terminalLinks: true };

    const result = await installPluginFromSakhaHub({
      spec: "sakhahub:demo",
      baseUrl: "https://sakhahub.ai",
      logger,
      acknowledgeSakhaHubRisk: true,
    });

    const failure = expectInstallFailure(result);
    expect(failure.code).toBe(SAKHAHUB_INSTALL_ERROR_CODE.SAKHAHUB_DOWNLOAD_BLOCKED);
    expect(failure.error).toBe("SakhaHub blocked this release; install was not started.");
    expect(failure.warning).toContain("SakhaHub flagged this release as malicious");
    expect(failure.warning).not.toContain("\u001b");
    expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining("BLOCKED"));
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining("SakhaHub flagged this release as malicious"),
    );
    const warning = logger.warn.mock.calls[0]?.[0] ?? "";
    expect(warning).toContain("\u001b]8");
    expect(warning).toContain("• Security scan");
    expect(warning).toContain("malicious");
    expect(warning).toContain("• Moderation      quarantined");
    expect(warning).toContain("• Finding         manual_moderation");
    expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining("manual_moderation"));
    expect(downloadSakhaHubPackageArchiveMock).not.toHaveBeenCalled();
    expect(installPluginFromArchiveMock).not.toHaveBeenCalled();
  });

  it("explains that a malicious plugin update will not be downloaded", async () => {
    mockCommunitySakhaHubPackageDetail();
    fetchSakhaHubPackageSecurityMock.mockResolvedValueOnce({
      package: {
        name: "demo",
        displayName: "Demo",
        family: "code-plugin",
      },
      release: {
        version: "2026.3.22",
      },
      trust: {
        scanStatus: "malicious",
        moderationState: "quarantined",
        blockedFromDownload: true,
        reasons: ["scan:malicious"],
        pending: false,
        stale: false,
      },
    });
    const logger = createLoggerSpies();

    const result = await installPluginFromSakhaHub({
      spec: "sakhahub:demo",
      baseUrl: "https://sakhahub.ai",
      logger,
      mode: "update",
    });

    const failure = expectInstallFailure(result);
    expect(failure.code).toBe(SAKHAHUB_INSTALL_ERROR_CODE.SAKHAHUB_DOWNLOAD_BLOCKED);
    const warning = logger.warn.mock.calls[0]?.[0] ?? "";
    expect(warning).toContain(
      "Latest plugin version is marked malicious; Sakha will not download it.",
    );
    expect(warning).toContain(
      "Uninstall the installed plugin unless you have independently reviewed it.",
    );
    expect(warning).not.toContain("Choose a different version");
    expect(warning).not.toContain("/security/static-analysis");
    expect(warning).not.toContain("/security/virustotal");
    expect(downloadSakhaHubPackageArchiveMock).not.toHaveBeenCalled();
    expect(installPluginFromArchiveMock).not.toHaveBeenCalled();
  });

  it("includes the blocked-download reason when other trust evidence exists", async () => {
    mockCommunitySakhaHubPackageDetail();
    fetchSakhaHubPackageSecurityMock.mockResolvedValueOnce({
      package: {
        name: "demo",
        displayName: "Demo",
        family: "code-plugin",
      },
      release: {
        version: "2026.3.22",
      },
      trust: {
        scanStatus: "clean",
        moderationState: null,
        blockedFromDownload: true,
        reasons: [],
        pending: false,
        stale: false,
      },
    });

    const result = await installPluginFromSakhaHub({
      spec: "sakhahub:demo",
      baseUrl: "https://sakhahub.ai",
    });

    const failure = expectInstallFailure(result);
    expect(failure.code).toBe(SAKHAHUB_INSTALL_ERROR_CODE.SAKHAHUB_DOWNLOAD_BLOCKED);
    expect(failure.warning).toContain("BLOCKED - SakhaHub blocked this release");
    expect(failure.warning).not.toContain("flagged this release as malicious");
    expect(failure.warning).toContain("Security scan   clean");
    expect(failure.warning).toContain("Download disabled by SakhaHub for this release");
    expect(downloadSakhaHubPackageArchiveMock).not.toHaveBeenCalled();
    expect(installPluginFromArchiveMock).not.toHaveBeenCalled();
  });

  it("requires acknowledgement before downloading non-clean SakhaHub releases", async () => {
    mockCommunitySakhaHubPackageDetail();
    fetchSakhaHubPackageSecurityMock.mockResolvedValueOnce({
      package: {
        name: "demo",
        displayName: "Demo",
        family: "code-plugin",
      },
      release: {
        version: "2026.3.22",
      },
      trust: {
        scanStatus: "not-run",
        moderationState: null,
        blockedFromDownload: false,
        reasons: [],
        pending: false,
        stale: false,
      },
    });

    const result = await installPluginFromSakhaHub({
      spec: "sakhahub:demo",
      baseUrl: "https://sakhahub.ai",
    });

    const failure = expectInstallFailure(result);
    expect(failure.code).toBe(SAKHAHUB_INSTALL_ERROR_CODE.SAKHAHUB_RISK_ACKNOWLEDGEMENT_REQUIRED);
    expect(failure.warning).toContain("WARNING - SakhaHub found security risks");
    expect(failure.warning).toContain("Security scan   not-run");
    expect(failure.warning).toContain("large local system blast radius");
    expect(failure.warning).toContain("before installing");
    expect(failure.warning).not.toContain("blockedFromDownload=false");
    expect(downloadSakhaHubPackageArchiveMock).not.toHaveBeenCalled();
    expect(installPluginFromArchiveMock).not.toHaveBeenCalled();
  });

  it("renders derived risk reasons when SakhaHub trust evidence fields are missing", async () => {
    mockCommunitySakhaHubPackageDetail();
    fetchSakhaHubPackageSecurityMock.mockResolvedValueOnce({
      package: {
        name: "demo",
        displayName: "Demo",
        family: "code-plugin",
      },
      release: {
        version: "2026.3.22",
      },
      trust: {
        scanStatus: null,
        moderationState: null,
        blockedFromDownload: false,
        reasons: [],
        pending: false,
        stale: false,
      },
    });

    const result = await installPluginFromSakhaHub({
      spec: "sakhahub:demo",
      baseUrl: "https://sakhahub.ai",
    });

    const failure = expectInstallFailure(result);
    expect(failure.code).toBe(SAKHAHUB_INSTALL_ERROR_CODE.SAKHAHUB_RISK_ACKNOWLEDGEMENT_REQUIRED);
    expect(failure.warning).toContain("WARNING - SakhaHub found security risks");
    expect(failure.warning).toContain("security scan status is missing");
    expect(downloadSakhaHubPackageArchiveMock).not.toHaveBeenCalled();
    expect(installPluginFromArchiveMock).not.toHaveBeenCalled();
  });

  it("uses update wording in non-clean SakhaHub release warnings during update", async () => {
    mockCommunitySakhaHubPackageDetail();
    fetchSakhaHubPackageSecurityMock.mockResolvedValueOnce({
      package: {
        name: "demo",
        displayName: "Demo",
        family: "code-plugin",
      },
      release: {
        version: "2026.3.22",
      },
      trust: {
        scanStatus: "not-run",
        moderationState: null,
        blockedFromDownload: false,
        reasons: [],
        pending: false,
        stale: false,
      },
    });

    const result = await installPluginFromSakhaHub({
      spec: "sakhahub:demo",
      baseUrl: "https://sakhahub.ai",
      mode: "update",
    });

    const failure = expectInstallFailure(result);
    expect(failure.code).toBe(SAKHAHUB_INSTALL_ERROR_CODE.SAKHAHUB_RISK_ACKNOWLEDGEMENT_REQUIRED);
    expect(failure.warning).toContain("before updating");
    expect(failure.warning).not.toContain("before installing");
    expect(downloadSakhaHubPackageArchiveMock).not.toHaveBeenCalled();
    expect(installPluginFromArchiveMock).not.toHaveBeenCalled();
  });

  it("sanitizes SakhaHub trust warning fields before logging", async () => {
    mockCommunitySakhaHubPackageDetail();
    const logger = createLoggerSpies();
    fetchSakhaHubPackageSecurityMock.mockResolvedValueOnce({
      package: {
        name: "demo",
        displayName: "Demo",
        family: "code-plugin",
      },
      release: {
        version: "2026.3.22",
      },
      trust: {
        scanStatus: "clean\u001b[2K",
        moderationState: null,
        blockedFromDownload: false,
        reasons: ["bad\nreason"],
        pending: false,
        stale: false,
      },
    });

    await installPluginFromSakhaHub({
      spec: "sakhahub:demo",
      baseUrl: "https://sakhahub.ai",
      logger,
    });

    const warning = logger.warn.mock.calls[0]?.[0];
    expect(warning).toContain("bad\\nreason");
    expect(warning).not.toContain("\u001b");
    expect(warning).not.toContain("bad\nreason");
  });

  it("requires acknowledgement before downloading releases with unknown moderation state", async () => {
    mockCommunitySakhaHubPackageDetail();
    fetchSakhaHubPackageSecurityMock.mockResolvedValueOnce({
      package: {
        name: "demo",
        displayName: "Demo",
        family: "code-plugin",
      },
      release: {
        version: "2026.3.22",
      },
      trust: {
        scanStatus: "clean",
        moderationState: "manual-review",
        blockedFromDownload: false,
        reasons: [],
        pending: false,
        stale: false,
      },
    });

    const result = await installPluginFromSakhaHub({
      spec: "sakhahub:demo",
      baseUrl: "https://sakhahub.ai",
    });

    const failure = expectInstallFailure(result);
    expect(failure.code).toBe(SAKHAHUB_INSTALL_ERROR_CODE.SAKHAHUB_RISK_ACKNOWLEDGEMENT_REQUIRED);
    expect(downloadSakhaHubPackageArchiveMock).not.toHaveBeenCalled();
    expect(installPluginFromArchiveMock).not.toHaveBeenCalled();
  });

  it("stops when SakhaHub security identity does not match the requested release", async () => {
    mockCommunitySakhaHubPackageDetail();
    fetchSakhaHubPackageSecurityMock.mockResolvedValueOnce({
      package: {
        name: "demo",
        displayName: "Demo",
        family: "code-plugin",
      },
      release: {
        version: "2026.3.21",
      },
      trust: {
        scanStatus: "clean",
        moderationState: null,
        blockedFromDownload: false,
        reasons: [],
        pending: false,
        stale: false,
      },
    });

    const result = await installPluginFromSakhaHub({
      spec: "sakhahub:demo",
      baseUrl: "https://sakhahub.ai",
    });

    const failure = expectInstallFailure(result);
    expect(failure.code).toBe(SAKHAHUB_INSTALL_ERROR_CODE.SAKHAHUB_SECURITY_UNAVAILABLE);
    expect(failure.version).toBe("2026.3.22");
    expect(failure.error).toContain('returned version "2026.3.21"');
    expect(downloadSakhaHubPackageArchiveMock).not.toHaveBeenCalled();
    expect(installPluginFromArchiveMock).not.toHaveBeenCalled();
  });

  it("sanitizes SakhaHub security identity mismatch labels before returning errors", async () => {
    mockCommunitySakhaHubPackageDetail();
    fetchSakhaHubPackageSecurityMock.mockResolvedValueOnce({
      package: {
        name: "demo",
        displayName: "Demo",
        family: "code-plugin",
      },
      release: {
        version: "2026.3.21\nrewritten\u001b[2K",
      },
      trust: {
        scanStatus: "clean",
        moderationState: null,
        blockedFromDownload: false,
        reasons: [],
        pending: false,
        stale: false,
      },
    });

    const result = await installPluginFromSakhaHub({
      spec: "sakhahub:demo",
      baseUrl: "https://sakhahub.ai",
    });

    const failure = expectInstallFailure(result);
    expect(failure.code).toBe(SAKHAHUB_INSTALL_ERROR_CODE.SAKHAHUB_SECURITY_UNAVAILABLE);
    expect(failure.error).toContain('returned version "2026.3.21\\nrewritten"');
    expect(failure.error).not.toContain("\n");
    expect(failure.error).not.toContain("\u001b");
    expect(downloadSakhaHubPackageArchiveMock).not.toHaveBeenCalled();
    expect(installPluginFromArchiveMock).not.toHaveBeenCalled();
  });

  it("sanitizes SakhaHub security fetch failure labels before returning errors", async () => {
    fetchSakhaHubPackageDetailMock.mockResolvedValueOnce({
      package: {
        name: "demo\npkg",
        displayName: "Demo",
        family: "code-plugin",
        channel: "community",
        isOfficial: false,
        createdAt: 0,
        updatedAt: 0,
        compatibility: {
          pluginApiRange: ">=2026.3.22",
          minGatewayVersion: "2026.3.0",
        },
      },
    });
    fetchSakhaHubPackageSecurityMock.mockRejectedValueOnce(new Error("bad\nupstream\u001b[2K"));

    const result = await installPluginFromSakhaHub({
      spec: "sakhahub:demo",
      baseUrl: "https://sakhahub.ai",
    });

    const failure = expectInstallFailure(result);
    expect(failure.code).toBe(SAKHAHUB_INSTALL_ERROR_CODE.SAKHAHUB_SECURITY_UNAVAILABLE);
    expect(failure.error).toContain('"demo\\npkg@2026.3.22"');
    expect(failure.error).toContain("bad\\nupstream");
    expect(failure.error).not.toContain("\n");
    expect(failure.error).not.toContain("\u001b");
    expect(downloadSakhaHubPackageArchiveMock).not.toHaveBeenCalled();
    expect(installPluginFromArchiveMock).not.toHaveBeenCalled();
  });

  it("continues after a risky SakhaHub release is acknowledged", async () => {
    mockCommunitySakhaHubPackageDetail();
    const onSakhaHubRisk = vi.fn(async (_request: SakhaHubRiskAcknowledgementRequest) => true);
    const logger = { ...createLoggerSpies(), terminalLinks: true };
    fetchSakhaHubPackageSecurityMock.mockResolvedValueOnce({
      package: {
        name: "demo",
        displayName: "Demo",
        family: "code-plugin",
      },
      release: {
        version: "2026.3.22",
      },
      trust: {
        scanStatus: "suspicious",
        moderationState: null,
        blockedFromDownload: false,
        reasons: ["payload_strings"],
        pending: false,
        stale: false,
      },
    });

    const result = await installPluginFromSakhaHub({
      spec: "sakhahub:demo",
      baseUrl: "https://sakhahub.ai",
      logger,
      onSakhaHubRisk,
    });

    expectSuccessfulSakhaHubInstall(result, { sakhahubChannel: "community" });
    const success = expectInstallSuccess(result);
    expect(success.sakhahub?.sakhahubTrustDisposition).toBe("review-required");
    expect(success.sakhahub?.sakhahubTrustScanStatus).toBe("suspicious");
    expect(success.sakhahub?.sakhahubTrustReasons).toEqual(["payload_strings"]);
    expect(success.sakhahub?.sakhahubTrustCheckedAt).toMatch(
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u,
    );
    expect(success.sakhahub?.sakhahubTrustAcknowledgedAt).toMatch(
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u,
    );
    expect(onSakhaHubRisk).toHaveBeenCalledWith(
      expect.objectContaining({
        acknowledgementKind: "type-package",
        packageName: "demo",
        version: "2026.3.22",
        warning: expect.stringContaining("payload strings"),
      }),
    );
    expect(onSakhaHubRisk.mock.calls[0]?.[0].warning).not.toContain("\u001b");
    expect(logger.warn.mock.calls.map(([message]) => message).join("\n")).toContain("\u001b]8");
    expect(downloadSakhaHubPackageArchiveMock).toHaveBeenCalled();
  });

  it("warns for stale clean SakhaHub trust without requiring acknowledgement", async () => {
    mockCommunitySakhaHubPackageDetail();
    const onSakhaHubRisk = vi.fn(async () => false);
    const logger = createLoggerSpies();
    fetchSakhaHubPackageSecurityMock.mockResolvedValueOnce({
      package: {
        name: "demo",
        displayName: "Demo",
        family: "code-plugin",
      },
      release: {
        version: "2026.3.22",
      },
      trust: {
        scanStatus: "clean",
        moderationState: null,
        blockedFromDownload: false,
        reasons: [],
        pending: false,
        stale: true,
      },
    });

    const result = await installPluginFromSakhaHub({
      spec: "sakhahub:demo",
      baseUrl: "https://sakhahub.ai",
      logger,
      onSakhaHubRisk,
    });

    expectSuccessfulSakhaHubInstall(result, { sakhahubChannel: "community" });
    expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining("REVIEW RECOMMENDED"));
    expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining("scan data is stale"));
    expect(onSakhaHubRisk).not.toHaveBeenCalled();
  });

  it("warns for pending SakhaHub scans without requiring acknowledgement", async () => {
    mockCommunitySakhaHubPackageDetail();
    const onSakhaHubRisk = vi.fn(async () => false);
    const logger = createLoggerSpies();
    fetchSakhaHubPackageSecurityMock.mockResolvedValueOnce({
      package: {
        name: "demo",
        displayName: "Demo",
        family: "code-plugin",
      },
      release: {
        version: "2026.3.22",
      },
      trust: {
        scanStatus: "pending",
        moderationState: null,
        blockedFromDownload: false,
        reasons: ["scan:pending"],
        pending: true,
        stale: false,
      },
    });

    const result = await installPluginFromSakhaHub({
      spec: "sakhahub:demo",
      baseUrl: "https://sakhahub.ai",
      logger,
      onSakhaHubRisk,
    });

    expectSuccessfulSakhaHubInstall(result, { sakhahubChannel: "community" });
    expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining("REVIEW RECOMMENDED"));
    expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining("security scan is pending"));
    expect(onSakhaHubRisk).not.toHaveBeenCalled();
  });

  it("requires acknowledgement when pending reason codes appear without pending or stale trust", async () => {
    mockCommunitySakhaHubPackageDetail();
    fetchSakhaHubPackageSecurityMock.mockResolvedValueOnce({
      package: {
        name: "demo",
        displayName: "Demo",
        family: "code-plugin",
      },
      release: {
        version: "2026.3.22",
      },
      trust: {
        scanStatus: "pending",
        moderationState: null,
        blockedFromDownload: false,
        reasons: ["scan:pending"],
        pending: false,
        stale: false,
      },
    });

    const result = await installPluginFromSakhaHub({
      spec: "sakhahub:demo",
      baseUrl: "https://sakhahub.ai",
    });

    const failure = expectInstallFailure(result);
    expect(failure.code).toBe(SAKHAHUB_INSTALL_ERROR_CODE.SAKHAHUB_RISK_ACKNOWLEDGEMENT_REQUIRED);
    expect(failure.warning).toContain("WARNING - SakhaHub found security risks");
    expect(failure.warning).toContain("Security scan   pending");
    expect(failure.warning).toContain("scan pending");
    expect(failure.warning).not.toContain("blockedFromDownload=false");
    expect(downloadSakhaHubPackageArchiveMock).not.toHaveBeenCalled();
  });

  it("stops when the SakhaHub security response is unavailable", async () => {
    mockCommunitySakhaHubPackageDetail();
    fetchSakhaHubPackageSecurityMock.mockRejectedValueOnce(
      new SakhaHubRequestError({
        path: "/api/v1/packages/demo/versions/2026.3.22/security",
        status: 404,
        body: "not found",
      }),
    );

    const result = await installPluginFromSakhaHub({
      spec: "sakhahub:demo",
      baseUrl: "https://sakhahub.ai",
    });

    const failure = expectInstallFailure(result);
    expect(failure.code).toBe(SAKHAHUB_INSTALL_ERROR_CODE.SAKHAHUB_SECURITY_UNAVAILABLE);
    expect(failure.error).toContain("SakhaHub release trust check failed");
    expect(downloadSakhaHubPackageArchiveMock).not.toHaveBeenCalled();
  });

  it("bypasses SakhaHub trust checks for official packages", async () => {
    fetchSakhaHubPackageDetailMock.mockResolvedValueOnce({
      package: {
        name: "demo",
        displayName: "Demo",
        family: "code-plugin",
        channel: "official",
        isOfficial: true,
        createdAt: 0,
        updatedAt: 0,
        verification: {
          tier: "source-linked",
          sourceRepo: "sakha/sakha",
        },
      },
    });
    fetchSakhaHubPackageSecurityMock.mockRejectedValueOnce(new Error("should not be called"));

    const result = await installPluginFromSakhaHub({
      spec: "sakhahub:demo",
      baseUrl: "https://sakhahub.ai",
    });

    const success = expectInstallSuccess(result);
    expect(success.sakhahub?.sakhahubTrustDisposition).toBeUndefined();
    expect(success.sakhahub?.sakhahubTrustScanStatus).toBeUndefined();
    expect(fetchSakhaHubPackageSecurityMock).not.toHaveBeenCalled();
    expect(archiveInstallCall().trustedSourceLinkedOfficialInstall).toBe(true);
    expect(archiveInstallCall().installPolicyRequest?.source).toEqual({
      kind: "sakhahub",
      authority: "official",
      mutable: false,
      network: true,
    });
  });

  it("resolves explicit SakhaHub dist tags before fetching version metadata", async () => {
    parseSakhaHubPluginSpecMock.mockReturnValueOnce({ name: "demo", version: "latest" });
    fetchSakhaHubPackageDetailMock.mockResolvedValueOnce({
      package: {
        name: "demo",
        displayName: "Demo",
        family: "code-plugin",
        channel: "official",
        isOfficial: true,
        createdAt: 0,
        updatedAt: 0,
        tags: {
          latest: "2026.3.22",
        },
        compatibility: {
          pluginApiRange: ">=2026.3.22",
          minGatewayVersion: "2026.3.0",
        },
      },
    });

    const result = await installPluginFromSakhaHub({
      spec: "sakhahub:demo@latest",
      baseUrl: "https://sakhahub.ai",
    });

    expectSuccessfulSakhaHubInstall(result);
    expect(packageVersionCall().name).toBe("demo");
    expect(packageVersionCall().version).toBe("2026.3.22");
    expect(archiveDownloadCall().name).toBe("demo");
    expect(archiveDownloadCall().version).toBe("2026.3.22");
  });

  it("returns SakhaPack metadata from compatible SakhaHub package versions", async () => {
    fetchSakhaHubPackageVersionMock.mockResolvedValueOnce({
      version: {
        version: "2026.3.22",
        createdAt: 0,
        changelog: "",
        sha256hash: "a9eac48c6129bc44b6f93c9a9f48f6c700d191b7279a1e1915f28df6f59bb1af",
        compatibility: {
          pluginApiRange: ">=2026.3.22",
          minGatewayVersion: "2026.3.0",
        },
        artifact: {
          kind: "npm-pack",
          format: "tgz",
          sha256: DEMO_SAKHAPACK_SHA256,
          size: 4096,
          npmIntegrity: "sha512-sakhapack",
          npmShasum: "1".repeat(40),
          npmTarballName: "demo-2026.3.22.tgz",
        },
      },
    });
    downloadSakhaHubPackageArchiveMock.mockResolvedValueOnce({
      archivePath: "/tmp/sakhahub-demo/demo-2026.3.22.tgz",
      integrity: DEMO_SAKHAPACK_INTEGRITY,
      sha256Hex: DEMO_SAKHAPACK_SHA256,
      artifact: "sakhapack",
      sakhapackHeaderSha256: DEMO_SAKHAPACK_SHA256,
      npmIntegrity: "sha512-sakhapack",
      npmShasum: "1".repeat(40),
      npmTarballName: "demo-2026.3.22.tgz",
      cleanup: archiveCleanupMock,
    });

    const result = await installPluginFromSakhaHub({
      spec: "sakhahub:demo",
      baseUrl: "https://sakhahub.ai",
    });

    const success = expectInstallSuccess(result);
    expect(success.sakhahub?.integrity).toBe(DEMO_SAKHAPACK_INTEGRITY);
    expect(success.sakhahub?.artifactKind).toBe("npm-pack");
    expect(success.sakhahub?.artifactFormat).toBe("tgz");
    expect(success.sakhahub?.npmIntegrity).toBe("sha512-sakhapack");
    expect(success.sakhahub?.npmShasum).toBe("1".repeat(40));
    expect(success.sakhahub?.npmTarballName).toBe("demo-2026.3.22.tgz");
    expect(success.sakhahub?.sakhapackSha256).toBe(DEMO_SAKHAPACK_SHA256);
    expect(success.sakhahub?.sakhapackSize).toBe(4096);
    expect(archiveDownloadCall().artifact).toBe("sakhapack");
    expect(archiveDownloadCall().name).toBe("demo");
    expect(archiveDownloadCall().version).toBe("2026.3.22");
  });

  it("uses the artifact resolver response as the install decision", async () => {
    fetchSakhaHubPackageVersionMock.mockClear();
    fetchSakhaHubPackageArtifactMock.mockResolvedValueOnce({
      package: {
        name: "demo",
        displayName: "Demo",
        family: "code-plugin",
      },
      version: {
        version: "2026.3.22",
        compatibility: {
          pluginApiRange: ">=2026.3.22",
          minGatewayVersion: "2026.3.0",
        },
      },
      artifact: {
        source: "sakhahub",
        artifactKind: "npm-pack",
        packageName: "demo",
        version: "2026.3.22",
        artifactSha256: DEMO_SAKHAPACK_SHA256,
        npmIntegrity: "sha512-sakhapack",
        npmShasum: "1".repeat(40),
      },
    });
    downloadSakhaHubPackageArchiveMock.mockResolvedValueOnce({
      archivePath: "/tmp/sakhahub-demo/demo-2026.3.22.tgz",
      integrity: DEMO_SAKHAPACK_INTEGRITY,
      sha256Hex: DEMO_SAKHAPACK_SHA256,
      artifact: "sakhapack",
      sakhapackHeaderSha256: DEMO_SAKHAPACK_SHA256,
      npmIntegrity: "sha512-sakhapack",
      npmShasum: "1".repeat(40),
      cleanup: archiveCleanupMock,
    });

    const result = await installPluginFromSakhaHub({
      spec: "sakhahub:demo",
      baseUrl: "https://sakhahub.ai",
    });

    const success = expectInstallSuccess(result);
    expect(success.sakhahub?.artifactKind).toBe("npm-pack");
    expect(success.sakhahub?.artifactFormat).toBe("tgz");
    expect(success.sakhahub?.npmIntegrity).toBe("sha512-sakhapack");
    expect(success.sakhahub?.npmShasum).toBe("1".repeat(40));
    expect(success.sakhahub?.sakhapackSha256).toBe(DEMO_SAKHAPACK_SHA256);
    expect(packageArtifactCall().name).toBe("demo");
    expect(packageArtifactCall().version).toBe("2026.3.22");
    expect(fetchSakhaHubPackageVersionMock).not.toHaveBeenCalled();
    expect(archiveDownloadCall().artifact).toBe("sakhapack");
    expect(archiveDownloadCall().name).toBe("demo");
    expect(archiveDownloadCall().version).toBe("2026.3.22");
  });

  it("accepts the live SakhaHub artifact resolver shape with kind/sha256 field names", async () => {
    fetchSakhaHubPackageVersionMock.mockClear();
    fetchSakhaHubPackageArtifactMock.mockResolvedValueOnce({
      package: {
        name: "demo",
        displayName: "Demo",
        family: "code-plugin",
      },
      version: "2026.3.22",
      artifact: {
        kind: "npm-pack",
        sha256: DEMO_SAKHAPACK_SHA256,
        npmIntegrity: "sha512-sakhapack",
        npmShasum: "1".repeat(40),
      } as unknown as SakhaHubResolvedArtifact,
    });
    downloadSakhaHubPackageArchiveMock.mockResolvedValueOnce({
      archivePath: "/tmp/sakhahub-demo/demo-2026.3.22.tgz",
      integrity: DEMO_SAKHAPACK_INTEGRITY,
      sha256Hex: DEMO_SAKHAPACK_SHA256,
      artifact: "sakhapack",
      sakhapackHeaderSha256: DEMO_SAKHAPACK_SHA256,
      npmIntegrity: "sha512-sakhapack",
      npmShasum: "1".repeat(40),
      cleanup: archiveCleanupMock,
    });

    const result = await installPluginFromSakhaHub({
      spec: "sakhahub:demo",
      baseUrl: "https://sakhahub.ai",
    });

    const success = expectInstallSuccess(result);
    expect(success.sakhahub?.artifactKind).toBe("npm-pack");
    expect(success.sakhahub?.artifactFormat).toBe("tgz");
    expect(success.sakhahub?.npmIntegrity).toBe("sha512-sakhapack");
    expect(success.sakhahub?.npmShasum).toBe("1".repeat(40));
    expect(success.sakhahub?.sakhapackSha256).toBe(DEMO_SAKHAPACK_SHA256);
    expect(fetchSakhaHubPackageVersionMock).not.toHaveBeenCalled();
    expect(archiveDownloadCall().artifact).toBe("sakhapack");
    expect(archiveDownloadCall().name).toBe("demo");
    expect(archiveDownloadCall().version).toBe("2026.3.22");
  });

  it("accepts the live SakhaHub legacy zip resolver shape with kind/sha256 field names", async () => {
    fetchSakhaHubPackageVersionMock.mockClear();
    fetchSakhaHubPackageArtifactMock.mockResolvedValueOnce({
      package: {
        name: "demo",
        displayName: "Demo",
        family: "code-plugin",
      },
      version: "2026.3.22",
      artifact: {
        kind: "legacy-zip",
        sha256: DEMO_ARCHIVE_SHA256,
      } as unknown as SakhaHubResolvedArtifact,
    });
    downloadSakhaHubPackageArchiveMock.mockResolvedValueOnce({
      archivePath: "/tmp/sakhahub-demo/archive.zip",
      integrity: DEMO_ARCHIVE_INTEGRITY,
      cleanup: archiveCleanupMock,
    });

    const result = await installPluginFromSakhaHub({
      spec: "sakhahub:demo",
      baseUrl: "https://sakhahub.ai",
    });

    const success = expectInstallSuccess(result);
    expect(success.pluginId).toBe("demo");
    expect(success.sakhahub?.artifactKind).toBe("legacy-zip");
    expect(success.sakhahub?.artifactFormat).toBe("zip");
    expect(success.sakhahub?.integrity).toBe(DEMO_ARCHIVE_INTEGRITY);
    expect(fetchSakhaHubPackageVersionMock).not.toHaveBeenCalled();
    expect(archiveDownloadCall().artifact).toBe("archive");
    expect(archiveDownloadCall().name).toBe("demo");
    expect(archiveDownloadCall().version).toBe("2026.3.22");
  });

  it("falls back to version metadata when the SakhaHub artifact resolver route is missing", async () => {
    fetchSakhaHubPackageArtifactMock.mockRejectedValueOnce(
      new SakhaHubRequestError({
        path: "/api/v1/packages/demo/versions/2026.3.22/artifact",
        status: 404,
        body: "Not Found",
      }),
    );
    fetchSakhaHubPackageVersionMock.mockResolvedValueOnce({
      package: {
        name: "demo",
        displayName: "Demo",
        family: "code-plugin",
      },
      version: {
        version: "2026.3.22",
        createdAt: 0,
        changelog: "",
        compatibility: {
          pluginApiRange: ">=2026.3.22",
          minGatewayVersion: "2026.3.0",
        },
        artifact: {
          kind: "npm-pack",
          format: "tgz",
          sha256: DEMO_SAKHAPACK_SHA256,
          size: 4096,
          npmIntegrity: "sha512-sakhapack",
          npmShasum: "1".repeat(40),
        },
      },
    });
    downloadSakhaHubPackageArchiveMock.mockResolvedValueOnce({
      archivePath: "/tmp/sakhahub-demo/demo-2026.3.22.tgz",
      integrity: DEMO_SAKHAPACK_INTEGRITY,
      sha256Hex: DEMO_SAKHAPACK_SHA256,
      artifact: "sakhapack",
      sakhapackHeaderSha256: DEMO_SAKHAPACK_SHA256,
      npmIntegrity: "sha512-sakhapack",
      npmShasum: "1".repeat(40),
      cleanup: archiveCleanupMock,
    });

    const result = await installPluginFromSakhaHub({
      spec: "sakhahub:demo",
      baseUrl: "https://sakhahub.ai",
    });

    const success = expectInstallSuccess(result);
    expect(success.sakhahub?.artifactKind).toBe("npm-pack");
    expect(success.sakhahub?.npmIntegrity).toBe("sha512-sakhapack");
    expect(success.sakhahub?.sakhapackSha256).toBe(DEMO_SAKHAPACK_SHA256);
    expect(packageVersionCall().name).toBe("demo");
    expect(packageVersionCall().version).toBe("2026.3.22");
    expect(archiveDownloadCall().artifact).toBe("sakhapack");
    expect(archiveDownloadCall().name).toBe("demo");
    expect(archiveDownloadCall().version).toBe("2026.3.22");
  });

  it("installs SakhaPack artifacts when version metadata has no legacy archive hash", async () => {
    fetchSakhaHubPackageVersionMock.mockResolvedValueOnce({
      version: {
        version: "2026.3.22",
        createdAt: 0,
        changelog: "",
        compatibility: {
          pluginApiRange: ">=2026.3.22",
          minGatewayVersion: "2026.3.0",
        },
        artifact: {
          kind: "npm-pack",
          format: "tgz",
          sha256: DEMO_SAKHAPACK_SHA256,
          size: 4096,
        },
      },
    });
    downloadSakhaHubPackageArchiveMock.mockResolvedValueOnce({
      archivePath: "/tmp/sakhahub-demo/demo-2026.3.22.tgz",
      integrity: DEMO_SAKHAPACK_INTEGRITY,
      sha256Hex: DEMO_SAKHAPACK_SHA256,
      artifact: "sakhapack",
      sakhapackHeaderSha256: DEMO_SAKHAPACK_SHA256,
      cleanup: archiveCleanupMock,
    });

    const result = await installPluginFromSakhaHub({
      spec: "sakhahub:demo",
      baseUrl: "https://sakhahub.ai",
    });

    const success = expectInstallSuccess(result);
    expect(success.sakhahub?.integrity).toBe(DEMO_SAKHAPACK_INTEGRITY);
    expect(success.sakhahub?.sakhapackSha256).toBe(DEMO_SAKHAPACK_SHA256);
    expect(archiveDownloadCall().artifact).toBe("sakhapack");
    expect(archiveInstallCall().archivePath).toBe("/tmp/sakhahub-demo/demo-2026.3.22.tgz");
  });

  it("rejects SakhaPack artifacts when the download digest does not match version metadata", async () => {
    const mismatchedSha256 = "cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc";
    fetchSakhaHubPackageVersionMock.mockResolvedValueOnce({
      version: {
        version: "2026.3.22",
        createdAt: 0,
        changelog: "",
        compatibility: {
          pluginApiRange: ">=2026.3.22",
          minGatewayVersion: "2026.3.0",
        },
        artifact: {
          kind: "npm-pack",
          format: "tgz",
          sha256: DEMO_SAKHAPACK_SHA256,
        },
      },
    });
    downloadSakhaHubPackageArchiveMock.mockResolvedValueOnce({
      archivePath: "/tmp/sakhahub-demo/demo-2026.3.22.tgz",
      integrity: `sha256-${Buffer.from(mismatchedSha256, "hex").toString("base64")}`,
      sha256Hex: mismatchedSha256,
      artifact: "sakhapack",
      sakhapackHeaderSha256: mismatchedSha256,
      cleanup: archiveCleanupMock,
    });

    const result = await installPluginFromSakhaHub({
      spec: "sakhahub:demo",
      baseUrl: "https://sakhahub.ai",
    });

    const failure = expectInstallFailure(result);
    expect(failure.code).toBe(SAKHAHUB_INSTALL_ERROR_CODE.ARCHIVE_INTEGRITY_MISMATCH);
    expect(failure.error).toBe(
      `SakhaHub SakhaPack integrity mismatch for "demo@2026.3.22": expected ${DEMO_SAKHAPACK_SHA256}, got ${mismatchedSha256}.`,
    );
    expect(installPluginFromArchiveMock).not.toHaveBeenCalled();
    expect(archiveCleanupMock).toHaveBeenCalledTimes(1);
  });

  it("points explicit SakhaHub SakhaPack download failures at npm during launch rollout", async () => {
    fetchSakhaHubPackageVersionMock.mockResolvedValueOnce({
      version: {
        version: "2026.3.22",
        createdAt: 0,
        changelog: "",
        compatibility: {
          pluginApiRange: ">=2026.3.22",
          minGatewayVersion: "2026.3.0",
        },
        artifact: {
          kind: "npm-pack",
          format: "tgz",
          sha256: DEMO_SAKHAPACK_SHA256,
        },
      },
    });
    downloadSakhaHubPackageArchiveMock.mockRejectedValueOnce(
      new SakhaHubRequestError({
        path: "/api/v1/packages/demo/versions/2026.3.22/artifact/download",
        status: 404,
        body: "Not Found",
      }),
    );

    const result = await installPluginFromSakhaHub({
      spec: "sakhahub:demo",
      baseUrl: "https://sakhahub.ai",
    });

    const failure = expectInstallFailure(result);
    expect(failure.error).toBe(
      'SakhaHub artifact download for "demo@2026.3.22" is not available yet (SakhaHub /api/v1/packages/demo/versions/2026.3.22/artifact/download failed (404): Not Found). Use "npm:demo@2026.3.22" for launch installs while SakhaHub artifact routing is being rolled out.',
    );
    expect(failure.code).toBe(SAKHAHUB_INSTALL_ERROR_CODE.ARTIFACT_DOWNLOAD_UNAVAILABLE);
    expect(archiveDownloadCall().artifact).toBe("sakhapack");
    expect(installPluginFromArchiveMock).not.toHaveBeenCalled();
  });

  it("treats blocked SakhaHub SakhaPack downloads as non-fallback trust failures", async () => {
    fetchSakhaHubPackageVersionMock.mockResolvedValueOnce({
      version: {
        version: "2026.3.22",
        createdAt: 0,
        changelog: "",
        compatibility: {
          pluginApiRange: ">=2026.3.22",
          minGatewayVersion: "2026.3.0",
        },
        artifact: {
          kind: "npm-pack",
          format: "tgz",
          sha256: DEMO_SAKHAPACK_SHA256,
        },
      },
    });
    downloadSakhaHubPackageArchiveMock.mockRejectedValueOnce(
      new SakhaHubRequestError({
        path: "/api/v1/packages/demo/versions/2026.3.22/artifact/download",
        status: 403,
        body: "Blocked: this package release has been flagged as malicious and cannot be downloaded.",
      }),
    );

    const result = await installPluginFromSakhaHub({
      spec: "sakhahub:demo",
      baseUrl: "https://sakhahub.ai",
    });

    const failure = expectInstallFailure(result);
    expect(failure.error).toBe(
      'SakhaHub blocked artifact download for "demo@2026.3.22"; install was not started. SakhaHub /api/v1/packages/demo/versions/2026.3.22/artifact/download failed (403): Blocked: this package release has been flagged as malicious and cannot be downloaded.',
    );
    expect(failure.code).toBe(SAKHAHUB_INSTALL_ERROR_CODE.SAKHAHUB_DOWNLOAD_BLOCKED);
    expect(failure.version).toBe("2026.3.22");
    expect(archiveDownloadCall().artifact).toBe("sakhapack");
    expect(installPluginFromArchiveMock).not.toHaveBeenCalled();
  });

  it("keeps generic forbidden SakhaHub SakhaPack downloads fallback-eligible", async () => {
    fetchSakhaHubPackageVersionMock.mockResolvedValueOnce({
      version: {
        version: "2026.3.22",
        createdAt: 0,
        changelog: "",
        compatibility: {
          pluginApiRange: ">=2026.3.22",
          minGatewayVersion: "2026.3.0",
        },
        artifact: {
          kind: "npm-pack",
          format: "tgz",
          sha256: DEMO_SAKHAPACK_SHA256,
        },
      },
    });
    downloadSakhaHubPackageArchiveMock.mockRejectedValueOnce(
      new SakhaHubRequestError({
        path: "/api/v1/packages/demo/versions/2026.3.22/artifact/download",
        status: 403,
        body: "Forbidden.",
      }),
    );

    const result = await installPluginFromSakhaHub({
      spec: "sakhahub:demo",
      baseUrl: "https://sakhahub.ai",
    });

    const failure = expectInstallFailure(result);
    expect(failure.code).toBe(SAKHAHUB_INSTALL_ERROR_CODE.ARTIFACT_UNAVAILABLE);
    expect(failure.error).toContain(
      'SakhaHub artifact download for "demo@2026.3.22" is not available yet',
    );
    expect(failure.error).toContain('Use "npm:demo@2026.3.22"');
    expect(failure.version).toBeUndefined();
    expect(archiveDownloadCall().artifact).toBe("sakhapack");
    expect(installPluginFromArchiveMock).not.toHaveBeenCalled();
  });

  it("does not persist package-level SakhaPack metadata for version records without SakhaPack facts", async () => {
    parseSakhaHubPluginSpecMock.mockReturnValueOnce({ name: "demo", version: "2026.3.21" });
    fetchSakhaHubPackageDetailMock.mockResolvedValueOnce({
      package: {
        name: "demo",
        displayName: "Demo",
        family: "code-plugin",
        channel: "official",
        isOfficial: true,
        createdAt: 0,
        updatedAt: 0,
        compatibility: {
          pluginApiRange: ">=2026.3.22",
          minGatewayVersion: "2026.3.0",
        },
        artifact: {
          kind: "npm-pack",
          format: "tgz",
          sha256: DEMO_SAKHAPACK_SHA256,
          size: 4096,
        },
      },
    });
    fetchSakhaHubPackageVersionMock.mockResolvedValueOnce({
      version: {
        version: "2026.3.21",
        createdAt: 0,
        changelog: "",
        sha256hash: "a9eac48c6129bc44b6f93c9a9f48f6c700d191b7279a1e1915f28df6f59bb1af",
        compatibility: {
          pluginApiRange: ">=2026.3.22",
          minGatewayVersion: "2026.3.0",
        },
      },
    });

    const result = await installPluginFromSakhaHub({
      spec: "sakhahub:demo@2026.3.21",
      baseUrl: "https://sakhahub.ai",
    });

    const success = expectInstallSuccess(result);
    expect(success.sakhahub?.source).toBe("sakhahub");
    expect(success.sakhahub?.sakhapackSha256).toBeUndefined();
    expect(success.sakhahub?.sakhapackSpecVersion).toBeUndefined();
    expect(success.sakhahub?.sakhapackManifestSha256).toBeUndefined();
    expect(success.sakhahub?.sakhapackSize).toBeUndefined();
  });

  it("does not inherit package-level compatibility when version-specific compatibility is absent for pinned older version", async () => {
    parseSakhaHubPluginSpecMock.mockReturnValueOnce({ name: "demo", version: "2026.6.8" });
    resolveLatestVersionFromPackageMock.mockReturnValue("2026.6.10");
    fetchSakhaHubPackageDetailMock.mockResolvedValueOnce({
      package: {
        name: "demo",
        displayName: "Demo",
        family: "code-plugin",
        channel: "official",
        isOfficial: true,
        createdAt: 0,
        updatedAt: 0,
        latestVersion: "2026.6.10",
        compatibility: {
          pluginApiRange: ">=2026.6.10",
          minGatewayVersion: "2026.6.10",
        },
      },
    });
    resolveCompatibilityHostVersionMock.mockReturnValue("2026.6.8");
    fetchSakhaHubPackageVersionMock.mockResolvedValueOnce({
      version: {
        version: "2026.6.8",
        createdAt: 0,
        changelog: "",
        sha256hash: "a9eac48c6129bc44b6f93c9a9f48f6c700d191b7279a1e1915f28df6f59bb1af",
      },
    });

    const result = await installPluginFromSakhaHub({
      spec: "sakhahub:demo@2026.6.8",
      baseUrl: "https://sakhahub.ai",
    });

    expectSuccessfulSakhaHubInstall(result);
  });

  it("recovers version-specific compatibility from version endpoint when artifact metadata is sparse", async () => {
    parseSakhaHubPluginSpecMock.mockReturnValueOnce({ name: "demo", version: "2026.6.8" });
    resolveLatestVersionFromPackageMock.mockReturnValue("2026.6.10");
    fetchSakhaHubPackageDetailMock.mockResolvedValueOnce({
      package: {
        name: "demo",
        displayName: "Demo",
        family: "code-plugin",
        channel: "official",
        isOfficial: true,
        createdAt: 0,
        updatedAt: 0,
        latestVersion: "2026.6.10",
        compatibility: {
          pluginApiRange: ">=2026.6.10",
          minGatewayVersion: "2026.6.10",
        },
      },
    });
    resolveCompatibilityHostVersionMock.mockReturnValue("2026.6.5");
    // Artifact endpoint returns sparse metadata (no compatibility).
    fetchSakhaHubPackageArtifactMock.mockResolvedValueOnce({
      version: {
        version: "2026.6.8",
        createdAt: 0,
        changelog: "",
        sha256hash: "a9eac48c6129bc44b6f93c9a9f48f6c700d191b7279a1e1915f28df6f59bb1af",
      },
    });
    // Version endpoint has the real version-specific compatibility.
    fetchSakhaHubPackageVersionMock.mockResolvedValueOnce({
      version: {
        version: "2026.6.8",
        createdAt: 0,
        changelog: "",
        sha256hash: "a9eac48c6129bc44b6f93c9a9f48f6c700d191b7279a1e1915f28df6f59bb1af",
        compatibility: {
          pluginApiRange: ">=2026.6.8",
          minGatewayVersion: "2026.6.8",
        },
      },
    });

    const result = await installPluginFromSakhaHub({
      spec: "sakhahub:demo@2026.6.8",
      baseUrl: "https://sakhahub.ai",
    });

    const failure = expectInstallFailure(result);
    expect(failure.error).toContain("2026.6.8");
  });

  it("fails closed when version endpoint is unavailable for sparse artifact metadata on pinned version", async () => {
    parseSakhaHubPluginSpecMock.mockReturnValueOnce({ name: "demo", version: "2026.6.8" });
    resolveLatestVersionFromPackageMock.mockReturnValue("2026.6.10");
    fetchSakhaHubPackageDetailMock.mockResolvedValueOnce({
      package: {
        name: "demo",
        displayName: "Demo",
        family: "code-plugin",
        channel: "official",
        isOfficial: true,
        createdAt: 0,
        updatedAt: 0,
        latestVersion: "2026.6.10",
        compatibility: {
          pluginApiRange: ">=2026.6.10",
          minGatewayVersion: "2026.6.10",
        },
      },
    });
    resolveCompatibilityHostVersionMock.mockReturnValue("2026.6.8");
    // Artifact endpoint returns sparse metadata (no compatibility).
    fetchSakhaHubPackageArtifactMock.mockResolvedValueOnce({
      version: {
        version: "2026.6.8",
        createdAt: 0,
        changelog: "",
        sha256hash: "a9eac48c6129bc44b6f93c9a9f48f6c700d191b7279a1e1915f28df6f59bb1af",
      },
    });
    // Version endpoint fails.
    fetchSakhaHubPackageVersionMock.mockRejectedValueOnce(new Error("500 Internal Server Error"));

    const result = await installPluginFromSakhaHub({
      spec: "sakhahub:demo@2026.6.8",
      baseUrl: "https://sakhahub.ai",
    });

    const failure = expectInstallFailure(result);
    expect(failure.ok).toBe(false);
  });

  it("enforces package-level compatibility for unpinned latest install when version response omits compatibility", async () => {
    resolveLatestVersionFromPackageMock.mockReturnValue("2026.6.10");
    fetchSakhaHubPackageDetailMock.mockResolvedValueOnce({
      package: {
        name: "demo",
        displayName: "Demo",
        family: "code-plugin",
        channel: "official",
        isOfficial: true,
        createdAt: 0,
        updatedAt: 0,
        latestVersion: "2026.6.10",
        compatibility: {
          pluginApiRange: ">=2026.6.10",
          minGatewayVersion: "2026.6.10",
        },
      },
    });
    resolveCompatibilityHostVersionMock.mockReturnValue("2026.6.8");
    fetchSakhaHubPackageVersionMock.mockResolvedValueOnce({
      version: {
        version: "2026.6.10",
        createdAt: 0,
        changelog: "",
        sha256hash: "a9eac48c6129bc44b6f93c9a9f48f6c700d191b7279a1e1915f28df6f59bb1af",
      },
    });

    const result = await installPluginFromSakhaHub({
      spec: "sakhahub:demo",
      baseUrl: "https://sakhahub.ai",
    });

    const failure = expectInstallFailure(result);
    expect(failure.error).toContain("2026.6.10");
  });

  it("installs when SakhaHub advertises a wildcard plugin API range", async () => {
    fetchSakhaHubPackageVersionMock.mockResolvedValueOnce({
      version: {
        version: "2026.3.22",
        createdAt: 0,
        changelog: "",
        sha256hash: "a9eac48c6129bc44b6f93c9a9f48f6c700d191b7279a1e1915f28df6f59bb1af",
        compatibility: {
          pluginApiRange: "*",
          minGatewayVersion: "2026.3.0",
        },
      },
    });

    const result = await installPluginFromSakhaHub({
      spec: "sakhahub:demo",
      baseUrl: "https://sakhahub.ai",
    });

    expectSuccessfulSakhaHubInstall(result);
    expect(downloadSakhaHubPackageArchiveMock).toHaveBeenCalledTimes(1);
    expect(archiveInstallCall().archivePath).toBe("/tmp/sakhahub-demo/archive.zip");
    expect(archiveCleanupMock).toHaveBeenCalledTimes(1);
  });

  it("installs when a release correction runtime satisfies the base plugin API range", async () => {
    resolveCompatibilityHostVersionMock.mockReturnValueOnce("2026.5.3-1");
    fetchSakhaHubPackageVersionMock.mockResolvedValueOnce({
      version: {
        version: "2026.5.3",
        createdAt: 0,
        changelog: "",
        sha256hash: "a9eac48c6129bc44b6f93c9a9f48f6c700d191b7279a1e1915f28df6f59bb1af",
        compatibility: {
          pluginApiRange: ">=2026.5.3",
          minGatewayVersion: "2026.3.0",
        },
      },
    });

    const result = await installPluginFromSakhaHub({
      spec: "sakhahub:demo",
      baseUrl: "https://sakhahub.ai",
    });

    expectSuccessfulSakhaHubInstall(result);
    expect(downloadSakhaHubPackageArchiveMock).toHaveBeenCalledTimes(1);
    expect(archiveInstallCall().archivePath).toBe("/tmp/sakhahub-demo/archive.zip");
    expect(archiveCleanupMock).toHaveBeenCalledTimes(1);
  });

  it("installs when a beta runtime is on the same plugin API floor", async () => {
    resolveCompatibilityHostVersionMock.mockReturnValueOnce("2026.5.27-beta.1");
    fetchSakhaHubPackageVersionMock.mockResolvedValueOnce({
      version: {
        version: "2026.5.27",
        createdAt: 0,
        changelog: "",
        sha256hash: "a9eac48c6129bc44b6f93c9a9f48f6c700d191b7279a1e1915f28df6f59bb1af",
        compatibility: {
          pluginApiRange: ">=2026.5.27",
          minGatewayVersion: "2026.3.0",
        },
      },
    });

    const result = await installPluginFromSakhaHub({
      spec: "sakhahub:demo",
      baseUrl: "https://sakhahub.ai",
    });

    expectSuccessfulSakhaHubInstall(result);
    expect(downloadSakhaHubPackageArchiveMock).toHaveBeenCalledTimes(1);
    expect(archiveInstallCall().archivePath).toBe("/tmp/sakhahub-demo/archive.zip");
    expect(archiveCleanupMock).toHaveBeenCalledTimes(1);
  });

  it("does not let a wildcard plugin API range hide an invalid runtime version", async () => {
    resolveCompatibilityHostVersionMock.mockReturnValueOnce("invalid");
    fetchSakhaHubPackageVersionMock.mockResolvedValueOnce({
      version: {
        version: "2026.3.22",
        createdAt: 0,
        changelog: "",
        sha256hash: "a9eac48c6129bc44b6f93c9a9f48f6c700d191b7279a1e1915f28df6f59bb1af",
        compatibility: {
          pluginApiRange: "*",
          minGatewayVersion: "2026.3.0",
        },
      },
    });

    const result = await installPluginFromSakhaHub({
      spec: "sakhahub:demo",
    });

    const failure = expectInstallFailure(result);
    expect(failure.code).toBe(SAKHAHUB_INSTALL_ERROR_CODE.INCOMPATIBLE_PLUGIN_API);
    expect(failure.error).toBe(
      'Plugin "demo" requires plugin API *, but this Sakha runtime exposes invalid.',
    );
    expect(downloadSakhaHubPackageArchiveMock).not.toHaveBeenCalled();
    expect(installPluginFromArchiveMock).not.toHaveBeenCalled();
    expect(archiveCleanupMock).not.toHaveBeenCalled();
  });

  it("passes dangerous force unsafe install through to archive installs", async () => {
    await installPluginFromSakhaHub({
      spec: "sakhahub:demo",
      dangerouslyForceUnsafeInstall: true,
    });

    expect(archiveInstallCall().archivePath).toBe("/tmp/sakhahub-demo/archive.zip");
    expect(archiveInstallCall().dangerouslyForceUnsafeInstall).toBe(true);
  });

  it("cleans up the downloaded archive even when archive install fails", async () => {
    installPluginFromArchiveMock.mockResolvedValueOnce({
      ok: false,
      error: "bad archive",
    });

    const result = await installPluginFromSakhaHub({
      spec: "sakhahub:demo",
      baseUrl: "https://sakhahub.ai",
    });

    expect(expectInstallFailure(result).error).toBe("bad archive");
    expect(archiveCleanupMock).toHaveBeenCalledTimes(1);
  });

  it("accepts version-endpoint SHA-256 hashes expressed as raw hex", async () => {
    fetchSakhaHubPackageVersionMock.mockResolvedValueOnce({
      version: {
        version: "2026.3.22",
        createdAt: 0,
        changelog: "",
        sha256hash: "a9eac48c6129bc44b6f93c9a9f48f6c700d191b7279a1e1915f28df6f59bb1af",
        compatibility: {
          pluginApiRange: ">=2026.3.22",
          minGatewayVersion: "2026.3.0",
        },
      },
    });
    downloadSakhaHubPackageArchiveMock.mockResolvedValueOnce({
      archivePath: "/tmp/sakhahub-demo/archive.zip",
      integrity: "sha256-qerEjGEpvES2+Tyan0j2xwDRkbcnmh4ZFfKN9vWbsa8=",
      cleanup: archiveCleanupMock,
    });

    const result = await installPluginFromSakhaHub({
      spec: "sakhahub:demo",
    });

    const success = expectInstallSuccess(result);
    expect(success.pluginId).toBe("demo");
  });

  it("accepts version-endpoint SHA-256 hashes expressed as unpadded SRI", async () => {
    fetchSakhaHubPackageVersionMock.mockResolvedValueOnce({
      version: {
        version: "2026.3.22",
        createdAt: 0,
        changelog: "",
        sha256hash: "sha256-qerEjGEpvES2+Tyan0j2xwDRkbcnmh4ZFfKN9vWbsa8",
        compatibility: {
          pluginApiRange: ">=2026.3.22",
          minGatewayVersion: "2026.3.0",
        },
      },
    });
    downloadSakhaHubPackageArchiveMock.mockResolvedValueOnce({
      archivePath: "/tmp/sakhahub-demo/archive.zip",
      integrity: DEMO_ARCHIVE_INTEGRITY,
      cleanup: archiveCleanupMock,
    });

    const result = await installPluginFromSakhaHub({
      spec: "sakhahub:demo",
    });

    const success = expectInstallSuccess(result);
    expect(success.pluginId).toBe("demo");
  });

  it("falls back to strict files[] verification when sha256hash is missing", async () => {
    const archive = await createSakhaHubArchive({
      "sakha.plugin.json": '{"id":"demo"}',
      "dist/index.js": 'export const demo = "ok";',
      "_meta.json": '{"slug":"demo","version":"2026.3.22"}',
    });
    fetchSakhaHubPackageVersionMock.mockResolvedValueOnce({
      version: {
        version: "2026.3.22",
        createdAt: 0,
        changelog: "",
        sha256hash: null,
        files: [
          {
            path: "dist/index.js",
            size: 25,
            sha256: sha256Hex('export const demo = "ok";'),
          },
          {
            path: "sakha.plugin.json",
            size: 13,
            sha256: sha256Hex('{"id":"demo"}'),
          },
        ],
        compatibility: {
          pluginApiRange: ">=2026.3.22",
          minGatewayVersion: "2026.3.0",
        },
      },
    });
    downloadSakhaHubPackageArchiveMock.mockResolvedValueOnce({
      ...archive,
      cleanup: archiveCleanupMock,
    });
    const logger = createLoggerSpies();

    const result = await installPluginFromSakhaHub({
      spec: "sakhahub:demo",
      logger,
    });

    const success = expectInstallSuccess(result);
    expect(success.pluginId).toBe("demo");
    expect(logger.warn).toHaveBeenCalledWith(
      'SakhaHub package "demo@2026.3.22" is missing sha256hash; falling back to files[] verification. Validated files: dist/index.js, sakha.plugin.json. Validated generated metadata files present in archive: _meta.json (JSON parse plus slug/version match only).',
    );
  });

  it("validates _meta.json against canonical package and resolved version metadata", async () => {
    const archive = await createSakhaHubArchive({
      "sakha.plugin.json": '{"id":"demo"}',
      "_meta.json": '{"slug":"demo","version":"2026.3.22"}',
    });
    parseSakhaHubPluginSpecMock.mockReturnValueOnce({ name: "DemoAlias", version: "latest" });
    fetchSakhaHubPackageDetailMock.mockResolvedValueOnce({
      package: {
        name: "demo",
        displayName: "Demo",
        family: "code-plugin",
        channel: "official",
        isOfficial: true,
        createdAt: 0,
        updatedAt: 0,
        compatibility: {
          pluginApiRange: ">=2026.3.22",
          minGatewayVersion: "2026.3.0",
        },
      },
    });
    fetchSakhaHubPackageVersionMock.mockResolvedValueOnce({
      version: {
        version: "2026.3.22",
        createdAt: 0,
        changelog: "",
        sha256hash: null,
        files: [
          {
            path: "sakha.plugin.json",
            size: 13,
            sha256: sha256Hex('{"id":"demo"}'),
          },
        ],
        compatibility: {
          pluginApiRange: ">=2026.3.22",
          minGatewayVersion: "2026.3.0",
        },
      },
    });
    downloadSakhaHubPackageArchiveMock.mockResolvedValueOnce({
      ...archive,
      cleanup: archiveCleanupMock,
    });
    const logger = createLoggerSpies();

    const result = await installPluginFromSakhaHub({
      spec: "sakhahub:DemoAlias@latest",
      logger,
    });

    const success = expectInstallSuccess(result);
    expect(success.pluginId).toBe("demo");
    expect(success.version).toBe("2026.3.22");
    expect(packageDetailCall().name).toBe("DemoAlias");
    expect(packageVersionCall().name).toBe("demo");
    expect(packageVersionCall().version).toBe("latest");
    expect(fetchSakhaHubPackageSecurityMock).not.toHaveBeenCalled();
    expect(archiveDownloadCall().name).toBe("demo");
    expect(success.packageName).toBe("demo");
    expect(success.sakhahub?.sakhahubPackage).toBe("demo");
    expect(logger.warn).toHaveBeenCalledWith(
      'SakhaHub package "demo@2026.3.22" is missing sha256hash; falling back to files[] verification. Validated files: sakha.plugin.json. Validated generated metadata files present in archive: _meta.json (JSON parse plus slug/version match only).',
    );
  });

  it("fails closed when sha256hash is present but unrecognized instead of silently falling back", async () => {
    fetchSakhaHubPackageVersionMock.mockResolvedValueOnce({
      version: {
        version: "2026.3.22",
        createdAt: 0,
        changelog: "",
        sha256hash: "definitely-not-a-sha256",
        files: [
          {
            path: "sakha.plugin.json",
            size: 13,
            sha256: sha256Hex('{"id":"demo"}'),
          },
        ],
        compatibility: {
          pluginApiRange: ">=2026.3.22",
          minGatewayVersion: "2026.3.0",
        },
      },
    });

    const result = await installPluginFromSakhaHub({
      spec: "sakhahub:demo",
    });

    const failure = expectInstallFailure(result);
    expect(failure.code).toBe(SAKHAHUB_INSTALL_ERROR_CODE.MISSING_ARCHIVE_INTEGRITY);
    expect(failure.error).toBe(
      'SakhaHub version metadata for "demo@2026.3.22" has an invalid sha256hash (unrecognized value "definitely-not-a-sha256").',
    );
    expect(downloadSakhaHubPackageArchiveMock).not.toHaveBeenCalled();
  });

  it("rejects SakhaHub installs when sha256hash is explicitly null and files[] is unavailable", async () => {
    fetchSakhaHubPackageVersionMock.mockResolvedValueOnce({
      version: {
        version: "2026.3.22",
        createdAt: 0,
        changelog: "",
        sha256hash: null,
        compatibility: {
          pluginApiRange: ">=2026.3.22",
          minGatewayVersion: "2026.3.0",
        },
      },
    });

    const result = await installPluginFromSakhaHub({
      spec: "sakhahub:demo",
    });

    const failure = expectInstallFailure(result);
    expect(failure.code).toBe(SAKHAHUB_INSTALL_ERROR_CODE.ARTIFACT_UNAVAILABLE);
    expect(failure.error).toBe(
      'SakhaHub package "demo@2026.3.22" does not expose a downloadable plugin artifact yet. Use "npm:demo@2026.3.22" for launch installs while SakhaHub artifact routing is being rolled out.',
    );
    expect(downloadSakhaHubPackageArchiveMock).not.toHaveBeenCalled();
  });

  it("checks trust before returning artifact-unavailable fallback errors", async () => {
    mockCommunitySakhaHubPackageDetail();
    fetchSakhaHubPackageVersionMock.mockResolvedValueOnce({
      version: {
        version: "2026.3.22",
        createdAt: 0,
        changelog: "",
        compatibility: {
          pluginApiRange: ">=2026.3.22",
          minGatewayVersion: "2026.3.0",
        },
      },
    });
    fetchSakhaHubPackageSecurityMock.mockResolvedValueOnce({
      package: {
        name: "demo",
        displayName: "Demo",
        family: "code-plugin",
      },
      release: {
        version: "2026.3.22",
      },
      trust: {
        scanStatus: "malicious",
        moderationState: "quarantined",
        blockedFromDownload: true,
        reasons: ["scan:malicious"],
        pending: false,
        stale: false,
      },
    });

    const result = await installPluginFromSakhaHub({
      spec: "sakhahub:demo",
      acknowledgeSakhaHubRisk: true,
    });

    const failure = expectInstallFailure(result);
    expect(failure.code).toBe(SAKHAHUB_INSTALL_ERROR_CODE.SAKHAHUB_DOWNLOAD_BLOCKED);
    expect(packageSecurityCall().name).toBe("demo");
    expect(failure.error).toBe("SakhaHub blocked this release; install was not started.");
    expect(failure.warning).toContain("BLOCKED - SakhaHub flagged this release as malicious");
    expect(downloadSakhaHubPackageArchiveMock).not.toHaveBeenCalled();
  });

  it("rejects SakhaHub installs when the version metadata has no archive hash or fallback files[]", async () => {
    fetchSakhaHubPackageVersionMock.mockResolvedValueOnce({
      version: {
        version: "2026.3.22",
        createdAt: 0,
        changelog: "",
        compatibility: {
          pluginApiRange: ">=2026.3.22",
          minGatewayVersion: "2026.3.0",
        },
      },
    });

    const result = await installPluginFromSakhaHub({
      spec: "sakhahub:demo",
    });

    const failure = expectInstallFailure(result);
    expect(failure.code).toBe(SAKHAHUB_INSTALL_ERROR_CODE.ARTIFACT_UNAVAILABLE);
    expect(failure.error).toBe(
      'SakhaHub package "demo@2026.3.22" does not expose a downloadable plugin artifact yet. Use "npm:demo@2026.3.22" for launch installs while SakhaHub artifact routing is being rolled out.',
    );
    expect(downloadSakhaHubPackageArchiveMock).not.toHaveBeenCalled();
  });

  it("fails closed when files[] contains a malformed entry", async () => {
    fetchSakhaHubPackageVersionMock.mockResolvedValueOnce({
      version: {
        version: "2026.3.22",
        createdAt: 0,
        changelog: "",
        files: [null as unknown as { path: string; sha256: string }],
        compatibility: {
          pluginApiRange: ">=2026.3.22",
          minGatewayVersion: "2026.3.0",
        },
      },
    });

    const result = await installPluginFromSakhaHub({
      spec: "sakhahub:demo",
    });

    const failure = expectInstallFailure(result);
    expect(failure.code).toBe(SAKHAHUB_INSTALL_ERROR_CODE.MISSING_ARCHIVE_INTEGRITY);
    expect(failure.error).toBe(
      'SakhaHub version metadata for "demo@2026.3.22" has an invalid files[0] entry (expected an object, got null).',
    );
    expect(downloadSakhaHubPackageArchiveMock).not.toHaveBeenCalled();
  });

  it("fails closed when files[] contains an invalid sha256", async () => {
    fetchSakhaHubPackageVersionMock.mockResolvedValueOnce({
      version: {
        version: "2026.3.22",
        createdAt: 0,
        changelog: "",
        files: [
          {
            path: "sakha.plugin.json",
            size: 13,
            sha256: "not-a-digest",
          },
        ],
        compatibility: {
          pluginApiRange: ">=2026.3.22",
          minGatewayVersion: "2026.3.0",
        },
      },
    });

    const result = await installPluginFromSakhaHub({
      spec: "sakhahub:demo",
    });

    expectInstallFailureFields(
      result,
      SAKHAHUB_INSTALL_ERROR_CODE.MISSING_ARCHIVE_INTEGRITY,
      'SakhaHub version metadata for "demo@2026.3.22" has an invalid files[0].sha256 (value "not-a-digest" is not a 64-character hexadecimal SHA-256 digest).',
    );
    expect(downloadSakhaHubPackageArchiveMock).not.toHaveBeenCalled();
  });

  it("fails closed when sha256hash is not a string", async () => {
    fetchSakhaHubPackageVersionMock.mockResolvedValueOnce({
      version: {
        version: "2026.3.22",
        createdAt: 0,
        changelog: "",
        sha256hash: 123 as unknown as string,
        compatibility: {
          pluginApiRange: ">=2026.3.22",
          minGatewayVersion: "2026.3.0",
        },
      },
    });

    const result = await installPluginFromSakhaHub({
      spec: "sakhahub:demo",
    });

    expectInstallFailureFields(
      result,
      SAKHAHUB_INSTALL_ERROR_CODE.MISSING_ARCHIVE_INTEGRITY,
      'SakhaHub version metadata for "demo@2026.3.22" has an invalid sha256hash (non-string value of type number).',
    );
    expect(downloadSakhaHubPackageArchiveMock).not.toHaveBeenCalled();
  });

  it("returns a typed install failure when the archive download throws", async () => {
    downloadSakhaHubPackageArchiveMock.mockRejectedValueOnce(new Error("network timeout"));

    const result = await installPluginFromSakhaHub({
      spec: "sakhahub:demo",
    });

    expect(expectInstallFailure(result).error).toBe("network timeout");
    expect(installPluginFromArchiveMock).not.toHaveBeenCalled();
  });

  it("returns a typed install failure when fallback archive verification cannot read the zip", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "sakha-sakhahub-archive-"));
    tempDirs.push(dir);
    const archivePath = path.join(dir, "archive.zip");
    await fs.writeFile(archivePath, "not-a-zip", "utf8");
    fetchSakhaHubPackageVersionMock.mockResolvedValueOnce({
      version: {
        version: "2026.3.22",
        createdAt: 0,
        changelog: "",
        files: [
          {
            path: "sakha.plugin.json",
            size: 13,
            sha256: sha256Hex('{"id":"demo"}'),
          },
        ],
        compatibility: {
          pluginApiRange: ">=2026.3.22",
          minGatewayVersion: "2026.3.0",
        },
      },
    });
    downloadSakhaHubPackageArchiveMock.mockResolvedValueOnce({
      archivePath,
      integrity: "sha256-not-used-in-fallback",
      cleanup: archiveCleanupMock,
    });

    const result = await installPluginFromSakhaHub({
      spec: "sakhahub:demo",
    });

    expectInstallFailureFields(
      result,
      SAKHAHUB_INSTALL_ERROR_CODE.ARCHIVE_INTEGRITY_MISMATCH,
      "SakhaHub archive fallback verification failed while reading the downloaded archive.",
    );
    expect(installPluginFromArchiveMock).not.toHaveBeenCalled();
  });

  it("rejects SakhaHub installs when the downloaded archive hash drifts from metadata", async () => {
    fetchSakhaHubPackageVersionMock.mockResolvedValueOnce({
      version: {
        version: "2026.3.22",
        createdAt: 0,
        changelog: "",
        sha256hash: "1111111111111111111111111111111111111111111111111111111111111111",
        compatibility: {
          pluginApiRange: ">=2026.3.22",
          minGatewayVersion: "2026.3.0",
        },
      },
    });
    downloadSakhaHubPackageArchiveMock.mockResolvedValueOnce({
      archivePath: "/tmp/sakhahub-demo/archive.zip",
      integrity: DEMO_ARCHIVE_INTEGRITY,
      cleanup: archiveCleanupMock,
    });

    const result = await installPluginFromSakhaHub({
      spec: "sakhahub:demo",
    });

    expectInstallFailureFields(
      result,
      SAKHAHUB_INSTALL_ERROR_CODE.ARCHIVE_INTEGRITY_MISMATCH,
      `SakhaHub archive integrity mismatch for "demo@2026.3.22": expected sha256-ERERERERERERERERERERERERERERERERERERERERERE=, got ${DEMO_ARCHIVE_INTEGRITY}.`,
    );
    expect(installPluginFromArchiveMock).not.toHaveBeenCalled();
    expect(archiveCleanupMock).toHaveBeenCalledTimes(1);
  });

  it("rejects fallback verification when an expected file is missing from the archive", async () => {
    const archive = await createSakhaHubArchive({
      "sakha.plugin.json": '{"id":"demo"}',
    });
    fetchSakhaHubPackageVersionMock.mockResolvedValueOnce({
      version: {
        version: "2026.3.22",
        createdAt: 0,
        changelog: "",
        files: [
          {
            path: "sakha.plugin.json",
            size: 13,
            sha256: sha256Hex('{"id":"demo"}'),
          },
          {
            path: "dist/index.js",
            size: 25,
            sha256: sha256Hex('export const demo = "ok";'),
          },
        ],
        compatibility: {
          pluginApiRange: ">=2026.3.22",
          minGatewayVersion: "2026.3.0",
        },
      },
    });
    downloadSakhaHubPackageArchiveMock.mockResolvedValueOnce({
      ...archive,
      cleanup: archiveCleanupMock,
    });

    const result = await installPluginFromSakhaHub({
      spec: "sakhahub:demo",
    });

    expectInstallFailureFields(
      result,
      SAKHAHUB_INSTALL_ERROR_CODE.ARCHIVE_INTEGRITY_MISMATCH,
      'SakhaHub archive contents do not match files[] metadata for "demo@2026.3.22": missing "dist/index.js".',
    );
    expect(installPluginFromArchiveMock).not.toHaveBeenCalled();
  });

  it("rejects fallback verification when the archive includes an unexpected file", async () => {
    const archive = await createSakhaHubArchive({
      "sakha.plugin.json": '{"id":"demo"}',
      "dist/index.js": 'export const demo = "ok";',
      "extra.txt": "surprise",
    });
    fetchSakhaHubPackageVersionMock.mockResolvedValueOnce({
      version: {
        version: "2026.3.22",
        createdAt: 0,
        changelog: "",
        files: [
          {
            path: "sakha.plugin.json",
            size: 13,
            sha256: sha256Hex('{"id":"demo"}'),
          },
          {
            path: "dist/index.js",
            size: 25,
            sha256: sha256Hex('export const demo = "ok";'),
          },
        ],
        compatibility: {
          pluginApiRange: ">=2026.3.22",
          minGatewayVersion: "2026.3.0",
        },
      },
    });
    downloadSakhaHubPackageArchiveMock.mockResolvedValueOnce({
      ...archive,
      cleanup: archiveCleanupMock,
    });

    const result = await installPluginFromSakhaHub({
      spec: "sakhahub:demo",
    });

    expectInstallFailureFields(
      result,
      SAKHAHUB_INSTALL_ERROR_CODE.ARCHIVE_INTEGRITY_MISMATCH,
      'SakhaHub archive contents do not match files[] metadata for "demo@2026.3.22": unexpected file "extra.txt".',
    );
    expect(installPluginFromArchiveMock).not.toHaveBeenCalled();
  });

  it("accepts root-level files[] paths and allows _meta.json as an unvalidated generated file", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "sakha-sakhahub-archive-"));
    tempDirs.push(dir);
    const archivePath = path.join(dir, "archive.zip");
    const zip = new JSZip();
    zip.file("scripts/search.py", "print('ok')\n");
    zip.file("SKILL.md", "# Demo\n");
    zip.file("_meta.json", '{"slug":"demo","version":"2026.3.22"}');
    const archiveBytes = await zip.generateAsync({ type: "nodebuffer" });
    await fs.writeFile(archivePath, archiveBytes);
    fetchSakhaHubPackageVersionMock.mockResolvedValueOnce({
      version: {
        version: "2026.3.22",
        createdAt: 0,
        changelog: "",
        files: [
          {
            path: "scripts/search.py",
            size: 12,
            sha256: sha256Hex("print('ok')\n"),
          },
          {
            path: "SKILL.md",
            size: 7,
            sha256: sha256Hex("# Demo\n"),
          },
        ],
        compatibility: {
          pluginApiRange: ">=2026.3.22",
          minGatewayVersion: "2026.3.0",
        },
      },
    });
    downloadSakhaHubPackageArchiveMock.mockResolvedValueOnce({
      archivePath,
      integrity: `sha256-${createHash("sha256").update(archiveBytes).digest("base64")}`,
      cleanup: archiveCleanupMock,
    });
    const logger = createLoggerSpies();

    const result = await installPluginFromSakhaHub({
      spec: "sakhahub:demo",
      logger,
    });

    expect(expectInstallSuccess(result).pluginId).toBe("demo");
    expect(logger.warn).toHaveBeenCalledWith(
      'SakhaHub package "demo@2026.3.22" is missing sha256hash; falling back to files[] verification. Validated files: SKILL.md, scripts/search.py. Validated generated metadata files present in archive: _meta.json (JSON parse plus slug/version match only).',
    );
  });

  it("omits the skipped-files suffix when no generated extras are present", async () => {
    const archive = await createSakhaHubArchive({
      "sakha.plugin.json": '{"id":"demo"}',
    });
    fetchSakhaHubPackageVersionMock.mockResolvedValueOnce({
      version: {
        version: "2026.3.22",
        createdAt: 0,
        changelog: "",
        files: [
          {
            path: "sakha.plugin.json",
            size: 13,
            sha256: sha256Hex('{"id":"demo"}'),
          },
        ],
        compatibility: {
          pluginApiRange: ">=2026.3.22",
          minGatewayVersion: "2026.3.0",
        },
      },
    });
    downloadSakhaHubPackageArchiveMock.mockResolvedValueOnce({
      ...archive,
      cleanup: archiveCleanupMock,
    });
    const logger = createLoggerSpies();

    const result = await installPluginFromSakhaHub({
      spec: "sakhahub:demo",
      logger,
    });

    expect(expectInstallSuccess(result).pluginId).toBe("demo");
    expect(logger.warn).toHaveBeenCalledWith(
      'SakhaHub package "demo@2026.3.22" is missing sha256hash; falling back to files[] verification. Validated files: sakha.plugin.json.',
    );
  });

  it("rejects fallback verification when _meta.json is not valid JSON", async () => {
    const archive = await createSakhaHubArchive({
      "sakha.plugin.json": '{"id":"demo"}',
      "_meta.json": "{not-json",
    });
    fetchSakhaHubPackageVersionMock.mockResolvedValueOnce({
      version: {
        version: "2026.3.22",
        createdAt: 0,
        changelog: "",
        files: [
          {
            path: "sakha.plugin.json",
            size: 13,
            sha256: sha256Hex('{"id":"demo"}'),
          },
        ],
        compatibility: {
          pluginApiRange: ">=2026.3.22",
          minGatewayVersion: "2026.3.0",
        },
      },
    });
    downloadSakhaHubPackageArchiveMock.mockResolvedValueOnce({
      ...archive,
      cleanup: archiveCleanupMock,
    });

    const result = await installPluginFromSakhaHub({
      spec: "sakhahub:demo",
    });

    expectInstallFailureFields(
      result,
      SAKHAHUB_INSTALL_ERROR_CODE.ARCHIVE_INTEGRITY_MISMATCH,
      'SakhaHub archive contents do not match files[] metadata for "demo@2026.3.22": _meta.json is not valid JSON.',
    );
    expect(installPluginFromArchiveMock).not.toHaveBeenCalled();
  });

  it("rejects fallback verification when _meta.json slug does not match the package name", async () => {
    const archive = await createSakhaHubArchive({
      "sakha.plugin.json": '{"id":"demo"}',
      "_meta.json": '{"slug":"wrong","version":"2026.3.22"}',
    });
    fetchSakhaHubPackageVersionMock.mockResolvedValueOnce({
      version: {
        version: "2026.3.22",
        createdAt: 0,
        changelog: "",
        files: [
          {
            path: "sakha.plugin.json",
            size: 13,
            sha256: sha256Hex('{"id":"demo"}'),
          },
        ],
        compatibility: {
          pluginApiRange: ">=2026.3.22",
          minGatewayVersion: "2026.3.0",
        },
      },
    });
    downloadSakhaHubPackageArchiveMock.mockResolvedValueOnce({
      ...archive,
      cleanup: archiveCleanupMock,
    });

    const result = await installPluginFromSakhaHub({
      spec: "sakhahub:demo",
    });

    expectInstallFailureFields(
      result,
      SAKHAHUB_INSTALL_ERROR_CODE.ARCHIVE_INTEGRITY_MISMATCH,
      'SakhaHub archive contents do not match files[] metadata for "demo@2026.3.22": _meta.json slug does not match the package name.',
    );
    expect(installPluginFromArchiveMock).not.toHaveBeenCalled();
  });

  it("rejects fallback verification when _meta.json exceeds the per-file size limit", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "sakha-sakhahub-archive-"));
    tempDirs.push(dir);
    const archivePath = path.join(dir, "archive.zip");
    await fs.writeFile(archivePath, "placeholder", "utf8");
    const oversizedMetaEntry = {
      name: "_meta.json",
      dir: false,
      _data: { uncompressedSize: 256 * 1024 * 1024 + 1 },
      nodeStream: vi.fn(),
    } as unknown as JSZip.JSZipObject;
    const listedFileEntry = {
      name: "sakha.plugin.json",
      dir: false,
      _data: { uncompressedSize: 13 },
      nodeStream: () => Readable.from([Buffer.from('{"id":"demo"}')]),
    } as unknown as JSZip.JSZipObject;
    const loadAsyncSpy = vi.spyOn(JSZip, "loadAsync").mockResolvedValueOnce({
      files: {
        "_meta.json": oversizedMetaEntry,
        "sakha.plugin.json": listedFileEntry,
      },
    } as unknown as JSZip);
    fetchSakhaHubPackageVersionMock.mockResolvedValueOnce({
      version: {
        version: "2026.3.22",
        createdAt: 0,
        changelog: "",
        files: [
          {
            path: "sakha.plugin.json",
            size: 13,
            sha256: sha256Hex('{"id":"demo"}'),
          },
        ],
        compatibility: {
          pluginApiRange: ">=2026.3.22",
          minGatewayVersion: "2026.3.0",
        },
      },
    });
    downloadSakhaHubPackageArchiveMock.mockResolvedValueOnce({
      archivePath,
      integrity: "sha256-not-used-in-fallback",
      cleanup: archiveCleanupMock,
    });

    const result = await installPluginFromSakhaHub({
      spec: "sakhahub:demo",
    });

    loadAsyncSpy.mockRestore();
    expectInstallFailureFields(
      result,
      SAKHAHUB_INSTALL_ERROR_CODE.ARCHIVE_INTEGRITY_MISMATCH,
      'SakhaHub archive fallback verification rejected "_meta.json" because it exceeds the per-file size limit.',
    );
    expect(installPluginFromArchiveMock).not.toHaveBeenCalled();
  });

  it("rejects fallback verification when archive directories alone exceed the entry limit", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "sakha-sakhahub-archive-"));
    tempDirs.push(dir);
    const archivePath = path.join(dir, "archive.zip");
    await fs.writeFile(archivePath, "placeholder", "utf8");
    const zipEntries = Object.fromEntries(
      Array.from({ length: 50_001 }, (_, index) => [
        `folder-${index}/`,
        {
          name: `folder-${index}/`,
          dir: true,
        },
      ]),
    );
    const loadAsyncSpy = vi.spyOn(JSZip, "loadAsync").mockResolvedValueOnce({
      files: zipEntries,
    } as unknown as JSZip);
    fetchSakhaHubPackageVersionMock.mockResolvedValueOnce({
      version: {
        version: "2026.3.22",
        createdAt: 0,
        changelog: "",
        files: [
          {
            path: "sakha.plugin.json",
            size: 13,
            sha256: sha256Hex('{"id":"demo"}'),
          },
        ],
        compatibility: {
          pluginApiRange: ">=2026.3.22",
          minGatewayVersion: "2026.3.0",
        },
      },
    });
    downloadSakhaHubPackageArchiveMock.mockResolvedValueOnce({
      archivePath,
      integrity: "sha256-not-used-in-fallback",
      cleanup: archiveCleanupMock,
    });

    const result = await installPluginFromSakhaHub({
      spec: "sakhahub:demo",
    });

    loadAsyncSpy.mockRestore();
    expectInstallFailureFields(
      result,
      SAKHAHUB_INSTALL_ERROR_CODE.ARCHIVE_INTEGRITY_MISMATCH,
      "SakhaHub archive fallback verification exceeded the archive entry limit.",
    );
    expect(installPluginFromArchiveMock).not.toHaveBeenCalled();
  });

  it("rejects fallback verification when the actual ZIP central directory exceeds the entry limit", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "sakha-sakhahub-archive-"));
    tempDirs.push(dir);
    const archivePath = path.join(dir, "archive.zip");
    await fs.writeFile(
      archivePath,
      createZipCentralDirectoryArchive({
        actualEntryCount: 50_001,
        declaredEntryCount: 1,
        declaredCentralDirectorySize: 0,
      }),
    );
    const loadAsyncSpy = vi.spyOn(JSZip, "loadAsync");
    fetchSakhaHubPackageVersionMock.mockResolvedValueOnce({
      version: {
        version: "2026.3.22",
        createdAt: 0,
        changelog: "",
        files: [
          {
            path: "sakha.plugin.json",
            size: 13,
            sha256: sha256Hex('{"id":"demo"}'),
          },
        ],
        compatibility: {
          pluginApiRange: ">=2026.3.22",
          minGatewayVersion: "2026.3.0",
        },
      },
    });
    downloadSakhaHubPackageArchiveMock.mockResolvedValueOnce({
      archivePath,
      integrity: "sha256-not-used-in-fallback",
      cleanup: archiveCleanupMock,
    });

    const result = await installPluginFromSakhaHub({
      spec: "sakhahub:demo",
    });

    loadAsyncSpy.mockRestore();
    expectInstallFailureFields(
      result,
      SAKHAHUB_INSTALL_ERROR_CODE.ARCHIVE_INTEGRITY_MISMATCH,
      "SakhaHub archive fallback verification exceeded the archive entry limit.",
    );
    expect(loadAsyncSpy).not.toHaveBeenCalled();
    expect(installPluginFromArchiveMock).not.toHaveBeenCalled();
  });

  it("rejects fallback verification when the downloaded archive exceeds the ZIP size limit", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "sakha-sakhahub-archive-"));
    tempDirs.push(dir);
    const archivePath = path.join(dir, "archive.zip");
    await fs.writeFile(archivePath, "placeholder", "utf8");
    const realStat = fs.stat.bind(fs);
    const statSpy = vi.spyOn(fs, "stat").mockImplementation(async (filePath, options) => {
      if (filePath === archivePath) {
        return {
          size: 256 * 1024 * 1024 + 1,
        } as Awaited<ReturnType<typeof fs.stat>>;
      }
      return await realStat(filePath, options);
    });
    fetchSakhaHubPackageVersionMock.mockResolvedValueOnce({
      version: {
        version: "2026.3.22",
        createdAt: 0,
        changelog: "",
        files: [
          {
            path: "sakha.plugin.json",
            size: 13,
            sha256: sha256Hex('{"id":"demo"}'),
          },
        ],
        compatibility: {
          pluginApiRange: ">=2026.3.22",
          minGatewayVersion: "2026.3.0",
        },
      },
    });
    downloadSakhaHubPackageArchiveMock.mockResolvedValueOnce({
      archivePath,
      integrity: "sha256-not-used-in-fallback",
      cleanup: archiveCleanupMock,
    });

    const result = await installPluginFromSakhaHub({
      spec: "sakhahub:demo",
    });

    statSpy.mockRestore();
    expectInstallFailureFields(
      result,
      SAKHAHUB_INSTALL_ERROR_CODE.ARCHIVE_INTEGRITY_MISMATCH,
      "SakhaHub archive fallback verification rejected the downloaded archive because it exceeds the ZIP archive size limit.",
    );
    expect(installPluginFromArchiveMock).not.toHaveBeenCalled();
  });

  it("rejects fallback verification when a file hash drifts from files[] metadata", async () => {
    const archive = await createSakhaHubArchive({
      "sakha.plugin.json": '{"id":"demo"}',
    });
    fetchSakhaHubPackageVersionMock.mockResolvedValueOnce({
      version: {
        version: "2026.3.22",
        createdAt: 0,
        changelog: "",
        files: [
          {
            path: "sakha.plugin.json",
            size: 13,
            sha256: "1".repeat(64),
          },
        ],
        compatibility: {
          pluginApiRange: ">=2026.3.22",
          minGatewayVersion: "2026.3.0",
        },
      },
    });
    downloadSakhaHubPackageArchiveMock.mockResolvedValueOnce({
      ...archive,
      cleanup: archiveCleanupMock,
    });

    const result = await installPluginFromSakhaHub({
      spec: "sakhahub:demo",
    });

    expectInstallFailureFields(
      result,
      SAKHAHUB_INSTALL_ERROR_CODE.ARCHIVE_INTEGRITY_MISMATCH,
      `SakhaHub archive contents do not match files[] metadata for "demo@2026.3.22": expected sakha.plugin.json to hash to ${"1".repeat(64)}, got ${sha256Hex('{"id":"demo"}')}.`,
    );
    expect(installPluginFromArchiveMock).not.toHaveBeenCalled();
  });

  it("rejects fallback metadata with an unsafe files[] path", async () => {
    fetchSakhaHubPackageVersionMock.mockResolvedValueOnce({
      version: {
        version: "2026.3.22",
        createdAt: 0,
        changelog: "",
        files: [
          {
            path: "../evil.txt",
            size: 4,
            sha256: "1".repeat(64),
          },
        ],
        compatibility: {
          pluginApiRange: ">=2026.3.22",
          minGatewayVersion: "2026.3.0",
        },
      },
    });

    const result = await installPluginFromSakhaHub({
      spec: "sakhahub:demo",
    });

    expectInstallFailureFields(
      result,
      SAKHAHUB_INSTALL_ERROR_CODE.MISSING_ARCHIVE_INTEGRITY,
      'SakhaHub version metadata for "demo@2026.3.22" has an invalid files[0].path (path "../evil.txt" contains dot segments).',
    );
    expect(downloadSakhaHubPackageArchiveMock).not.toHaveBeenCalled();
  });

  it("rejects fallback metadata with leading or trailing path whitespace", async () => {
    fetchSakhaHubPackageVersionMock.mockResolvedValueOnce({
      version: {
        version: "2026.3.22",
        createdAt: 0,
        changelog: "",
        files: [
          {
            path: "sakha.plugin.json ",
            size: 13,
            sha256: sha256Hex('{"id":"demo"}'),
          },
        ],
        compatibility: {
          pluginApiRange: ">=2026.3.22",
          minGatewayVersion: "2026.3.0",
        },
      },
    });

    const result = await installPluginFromSakhaHub({
      spec: "sakhahub:demo",
    });

    expectInstallFailureFields(
      result,
      SAKHAHUB_INSTALL_ERROR_CODE.MISSING_ARCHIVE_INTEGRITY,
      'SakhaHub version metadata for "demo@2026.3.22" has an invalid files[0].path (path "sakha.plugin.json " has leading or trailing whitespace).',
    );
    expect(downloadSakhaHubPackageArchiveMock).not.toHaveBeenCalled();
  });

  it("rejects fallback verification when the archive includes a whitespace-suffixed file path", async () => {
    const archive = await createSakhaHubArchive({
      "sakha.plugin.json": '{"id":"demo"}',
      "sakha.plugin.json ": '{"id":"demo"}',
    });
    fetchSakhaHubPackageVersionMock.mockResolvedValueOnce({
      version: {
        version: "2026.3.22",
        createdAt: 0,
        changelog: "",
        files: [
          {
            path: "sakha.plugin.json",
            size: 13,
            sha256: sha256Hex('{"id":"demo"}'),
          },
        ],
        compatibility: {
          pluginApiRange: ">=2026.3.22",
          minGatewayVersion: "2026.3.0",
        },
      },
    });
    downloadSakhaHubPackageArchiveMock.mockResolvedValueOnce({
      ...archive,
      cleanup: archiveCleanupMock,
    });

    const result = await installPluginFromSakhaHub({
      spec: "sakhahub:demo",
    });

    expectInstallFailureFields(
      result,
      SAKHAHUB_INSTALL_ERROR_CODE.ARCHIVE_INTEGRITY_MISMATCH,
      'SakhaHub archive contents do not match files[] metadata for "demo@2026.3.22": invalid package file path "sakha.plugin.json " (path "sakha.plugin.json " has leading or trailing whitespace).',
    );
    expect(installPluginFromArchiveMock).not.toHaveBeenCalled();
  });

  it("rejects fallback metadata with duplicate files[] paths", async () => {
    fetchSakhaHubPackageVersionMock.mockResolvedValueOnce({
      version: {
        version: "2026.3.22",
        createdAt: 0,
        changelog: "",
        files: [
          {
            path: "sakha.plugin.json",
            size: 13,
            sha256: sha256Hex('{"id":"demo"}'),
          },
          {
            path: "sakha.plugin.json",
            size: 13,
            sha256: sha256Hex('{"id":"demo"}'),
          },
        ],
        compatibility: {
          pluginApiRange: ">=2026.3.22",
          minGatewayVersion: "2026.3.0",
        },
      },
    });

    const result = await installPluginFromSakhaHub({
      spec: "sakhahub:demo",
    });

    expectInstallFailureFields(
      result,
      SAKHAHUB_INSTALL_ERROR_CODE.MISSING_ARCHIVE_INTEGRITY,
      'SakhaHub version metadata for "demo@2026.3.22" has duplicate files[] path "sakha.plugin.json".',
    );
    expect(downloadSakhaHubPackageArchiveMock).not.toHaveBeenCalled();
  });

  it("rejects fallback metadata when files[] includes generated _meta.json", async () => {
    fetchSakhaHubPackageVersionMock.mockResolvedValueOnce({
      version: {
        version: "2026.3.22",
        createdAt: 0,
        changelog: "",
        files: [
          {
            path: "_meta.json",
            size: 64,
            sha256: sha256Hex('{"slug":"demo","version":"2026.3.22"}'),
          },
        ],
        compatibility: {
          pluginApiRange: ">=2026.3.22",
          minGatewayVersion: "2026.3.0",
        },
      },
    });

    const result = await installPluginFromSakhaHub({
      spec: "sakhahub:demo",
    });

    expectInstallFailureFields(
      result,
      SAKHAHUB_INSTALL_ERROR_CODE.MISSING_ARCHIVE_INTEGRITY,
      'SakhaHub version metadata for "demo@2026.3.22" must not include generated file "_meta.json" in files[].',
    );
    expect(downloadSakhaHubPackageArchiveMock).not.toHaveBeenCalled();
  });

  it.each([
    {
      name: "rejects packages whose plugin API range exceeds the runtime version",
      setup: () => {
        resolveCompatibilityHostVersionMock.mockReturnValueOnce("2026.3.21");
      },
      spec: "sakhahub:demo",
      expected: {
        ok: false,
        code: SAKHAHUB_INSTALL_ERROR_CODE.INCOMPATIBLE_PLUGIN_API,
        error:
          'Plugin "demo" requires plugin API >=2026.3.22, but this Sakha runtime exposes 2026.3.21.',
      },
    },
    {
      name: "rejects skill families and redirects to skills install",
      setup: () => {
        fetchSakhaHubPackageDetailMock.mockResolvedValueOnce({
          package: {
            name: "calendar",
            displayName: "Calendar",
            family: "skill",
            channel: "official",
            isOfficial: true,
            ownerHandle: "sakha",
            createdAt: 0,
            updatedAt: 0,
          },
        });
      },
      spec: "sakhahub:calendar",
      expected: {
        ok: false,
        code: SAKHAHUB_INSTALL_ERROR_CODE.SKILL_PACKAGE,
        error: '"calendar" is a skill. Use "sakha skills install @sakha/calendar" instead.',
      },
    },
    {
      name: "redirects skill families before missing archive metadata checks",
      setup: () => {
        fetchSakhaHubPackageDetailMock.mockResolvedValueOnce({
          package: {
            name: "calendar",
            displayName: "Calendar",
            family: "skill",
            channel: "official",
            isOfficial: true,
            ownerHandle: "sakha",
            createdAt: 0,
            updatedAt: 0,
          },
        });
        fetchSakhaHubPackageVersionMock.mockResolvedValueOnce({
          version: {
            version: "2026.3.22",
            createdAt: 0,
            changelog: "",
          },
        });
      },
      spec: "sakhahub:calendar",
      expected: {
        ok: false,
        code: SAKHAHUB_INSTALL_ERROR_CODE.SKILL_PACKAGE,
        error: '"calendar" is a skill. Use "sakha skills install @sakha/calendar" instead.',
      },
    },
    {
      name: "returns typed package-not-found failures",
      setup: () => {
        fetchSakhaHubPackageDetailMock.mockRejectedValueOnce(
          new SakhaHubRequestError({
            path: "/api/v1/packages/demo",
            status: 404,
            body: "Package not found",
          }),
        );
      },
      spec: "sakhahub:demo",
      expected: {
        ok: false,
        code: SAKHAHUB_INSTALL_ERROR_CODE.PACKAGE_NOT_FOUND,
        error: "Package not found on SakhaHub.",
      },
    },
    {
      name: "returns typed version-not-found failures",
      setup: () => {
        parseSakhaHubPluginSpecMock.mockReturnValueOnce({ name: "demo", version: "9.9.9" });
        fetchSakhaHubPackageVersionMock.mockRejectedValueOnce(
          new SakhaHubRequestError({
            path: "/api/v1/packages/demo/versions/9.9.9",
            status: 404,
            body: "Version not found",
          }),
        );
      },
      spec: "sakhahub:demo@9.9.9",
      expected: {
        ok: false,
        code: SAKHAHUB_INSTALL_ERROR_CODE.VERSION_NOT_FOUND,
        error: "Version not found on SakhaHub: demo@9.9.9.",
      },
    },
  ] as const)("$name", async ({ setup, spec, expected }) => {
    await expectSakhaHubInstallError({ setup, spec, expected });
  });
});
