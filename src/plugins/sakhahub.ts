// Resolves SakhaHub plugin catalog entries and install metadata.
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import {
  normalizeLowercaseStringOrEmpty,
  normalizeOptionalString,
} from "@sakha/normalization-core/string-coerce";
import JSZip from "jszip";
import { visibleWidth } from "../../packages/terminal-core/src/ansi.js";
import { sanitizeTerminalText } from "../../packages/terminal-core/src/safe-text.js";
import { formatTerminalLink } from "../../packages/terminal-core/src/terminal-link.js";
import {
  ARCHIVE_LIMIT_ERROR_CODE,
  ArchiveLimitError,
  DEFAULT_MAX_ARCHIVE_BYTES_ZIP,
  DEFAULT_MAX_ENTRIES,
  DEFAULT_MAX_EXTRACTED_BYTES,
  DEFAULT_MAX_ENTRY_BYTES,
  loadZipArchiveWithPreflight,
} from "../infra/archive.js";
import { formatErrorMessage } from "../infra/errors.js";
import {
  ensureSakhaHubPackageTrustAcknowledged,
  type SakhaHubRiskAcknowledgementRequest,
} from "../infra/sakhahub-install-trust.js";
import {
  SakhaHubRequestError,
  downloadSakhaHubPackageArchive,
  fetchSakhaHubPackageArtifact,
  fetchSakhaHubPackageDetail,
  fetchSakhaHubPackageVersion,
  isDefaultSakhaHubBaseUrl,
  normalizeSakhaHubSha256Integrity,
  normalizeSakhaHubSha256Hex,
  parseSakhaHubPluginSpec,
  resolveSakhaHubBaseUrl,
  resolveLatestVersionFromPackage,
  satisfiesGatewayMinimum,
  satisfiesPluginApiRange,
  type SakhaHubPackageArtifactSummary,
  type SakhaHubPackageArtifactResolverResponse,
  type SakhaHubPackageCompatibility,
  type SakhaHubPackageDetail,
  type SakhaHubPackageSakhaPackSummary,
  type SakhaHubResolvedArtifact,
  type SakhaHubPackageVersion,
} from "../infra/sakhahub.js";
import { resolveCompatibilityHostVersion } from "../version.js";
import type { RuntimeVersionEnv } from "../version.js";
import type { InstallSafetyOverrides } from "./install-security-scan.js";
import { installPluginFromArchive, type InstallPluginResult } from "./install.js";
import {
  SAKHAHUB_INSTALL_ERROR_CODE,
  type SakhaHubInstallErrorCode,
} from "./sakhahub-error-codes.js";
import type { SakhaHubPluginInstallRecordFields } from "./sakhahub-install-records.js";

export { SAKHAHUB_INSTALL_ERROR_CODE };
export type { SakhaHubInstallErrorCode, SakhaHubRiskAcknowledgementRequest };

type PluginInstallLogger = {
  info?: (message: string) => void;
  warn?: (message: string) => void;
  terminalLinks?: boolean;
};

type SakhaHubInstallFailure = {
  ok: false;
  error: string;
  code?: SakhaHubInstallErrorCode;
  warning?: string;
  version?: string;
};

type SakhaHubFileEntryLike = {
  path?: unknown;
  sha256?: unknown;
};

type SakhaHubFileVerificationEntry = {
  path: string;
  sha256: string;
};

type SakhaHubArchiveVerification =
  | {
      kind: "archive-integrity";
      integrity: string;
    }
  | {
      kind: "file-list";
      files: SakhaHubFileVerificationEntry[];
    };

type SakhaHubArchiveVerificationResolution =
  | {
      ok: true;
      verification: SakhaHubArchiveVerification | null;
    }
  | SakhaHubInstallFailure;

type SakhaHubArtifactResolverVersion = NonNullable<
  Exclude<SakhaHubPackageArtifactResolverResponse["version"], string | null | undefined>
>;

type SakhaHubInstallArtifactDecision = {
  version: string;
  compatibility?: SakhaHubPackageCompatibility | null;
  verification: SakhaHubArchiveVerification | null;
  sakhapack?: SakhaHubPackageArtifactSummary | SakhaHubPackageSakhaPackSummary | null;
};

type SakhaHubArchiveFileVerificationResult =
  | {
      ok: true;
      validatedGeneratedPaths: string[];
    }
  | SakhaHubInstallFailure;

type JSZipObjectWithSize = JSZip.JSZipObject & {
  // Internal JSZip field from loadAsync() metadata. Use it only as a best-effort
  // size hint; the streaming byte checks below are the authoritative guard.
  _data?: {
    uncompressedSize?: number;
  };
};

const SAKHAHUB_GENERATED_ARCHIVE_METADATA_FILE = "_meta.json";

type SakhaHubArchiveEntryLimits = {
  maxEntryBytes: number;
  addArchiveBytes: (bytes: number) => boolean;
};

function normalizeSakhaHubSakhaPackInstallFields(
  sakhapack: SakhaHubPackageArtifactSummary | SakhaHubPackageSakhaPackSummary | null | undefined,
): Pick<
  SakhaHubPluginInstallRecordFields,
  | "artifactKind"
  | "artifactFormat"
  | "npmIntegrity"
  | "npmShasum"
  | "npmTarballName"
  | "sakhapackSha256"
  | "sakhapackSpecVersion"
  | "sakhapackManifestSha256"
  | "sakhapackSize"
> {
  const isNpmPackArtifact =
    sakhapack && "kind" in sakhapack && normalizeOptionalString(sakhapack.kind) === "npm-pack";
  const isLegacySakhaPack = sakhapack && "available" in sakhapack && sakhapack.available;
  if (!isNpmPackArtifact && !isLegacySakhaPack) {
    return {};
  }

  const sakhapackSha256 =
    typeof sakhapack.sha256 === "string" ? normalizeSakhaHubSha256Hex(sakhapack.sha256) : null;
  const sakhapackManifestSha256 =
    "manifestSha256" in sakhapack && typeof sakhapack.manifestSha256 === "string"
      ? normalizeSakhaHubSha256Hex(sakhapack.manifestSha256)
      : null;
  const sakhapackSpecVersion =
    "specVersion" in sakhapack &&
    typeof sakhapack.specVersion === "number" &&
    Number.isSafeInteger(sakhapack.specVersion) &&
    sakhapack.specVersion >= 0
      ? sakhapack.specVersion
      : undefined;
  const sakhapackSize =
    typeof sakhapack.size === "number" &&
    Number.isSafeInteger(sakhapack.size) &&
    sakhapack.size >= 0
      ? sakhapack.size
      : undefined;
  const npmIntegrity = normalizeOptionalString(sakhapack.npmIntegrity);
  const npmShasum = normalizeOptionalString(sakhapack.npmShasum);
  const npmTarballName = normalizeOptionalString(sakhapack.npmTarballName);
  return {
    artifactKind: "npm-pack",
    artifactFormat: "tgz",
    ...(npmIntegrity ? { npmIntegrity } : {}),
    ...(npmShasum ? { npmShasum } : {}),
    ...(npmTarballName ? { npmTarballName } : {}),
    ...(sakhapackSha256 ? { sakhapackSha256 } : {}),
    ...(sakhapackSpecVersion !== undefined ? { sakhapackSpecVersion } : {}),
    ...(sakhapackManifestSha256 ? { sakhapackManifestSha256 } : {}),
    ...(sakhapackSize !== undefined ? { sakhapackSize } : {}),
  };
}

function isTrustedSourceLinkedOfficialPackage(pkg: NonNullable<SakhaHubPackageDetail["package"]>) {
  const sourceRepo = normalizeOptionalString(pkg.verification?.sourceRepo);
  return (
    pkg.channel === "official" &&
    pkg.isOfficial &&
    pkg.verification?.tier === "source-linked" &&
    (sourceRepo === "sakha/sakha" ||
      sourceRepo === "github.com/sakha/sakha" ||
      sourceRepo === "https://github.com/sakha/sakha")
  );
}

function isDefaultOfficialSakhaHubPackage(params: {
  baseUrl?: string;
  pkg: NonNullable<SakhaHubPackageDetail["package"]>;
}): boolean {
  return (
    isDefaultSakhaHubBaseUrl(params.baseUrl) &&
    (params.pkg.channel === "official" || params.pkg.isOfficial)
  );
}

function resolveSakhaHubSakhaPackArtifactSha256(
  sakhapack: SakhaHubPackageArtifactSummary | SakhaHubPackageSakhaPackSummary | null | undefined,
): string | null {
  const isNpmPackArtifact =
    sakhapack && "kind" in sakhapack && normalizeOptionalString(sakhapack.kind) === "npm-pack";
  const isLegacySakhaPack = sakhapack && "available" in sakhapack && sakhapack.available;
  if ((!isNpmPackArtifact && !isLegacySakhaPack) || typeof sakhapack.sha256 !== "string") {
    return null;
  }
  return normalizeSakhaHubSha256Hex(sakhapack.sha256);
}

function resolveSakhaHubNpmIntegrity(
  sakhapack: SakhaHubPackageArtifactSummary | SakhaHubPackageSakhaPackSummary | null | undefined,
): string | null {
  return normalizeOptionalString(sakhapack?.npmIntegrity) ?? null;
}

function resolveSakhaHubNpmShasum(
  sakhapack: SakhaHubPackageArtifactSummary | SakhaHubPackageSakhaPackSummary | null | undefined,
): string | null {
  return normalizeOptionalString(sakhapack?.npmShasum) ?? null;
}

function resolveSakhaHubNpmTarballName(
  sakhapack: SakhaHubPackageArtifactSummary | SakhaHubPackageSakhaPackSummary | null | undefined,
): string | null {
  return normalizeOptionalString(sakhapack?.npmTarballName) ?? null;
}

function resolveSakhaHubNpmPackArtifact(
  version: NonNullable<SakhaHubPackageVersion["version"]>,
): SakhaHubPackageArtifactSummary | SakhaHubPackageSakhaPackSummary | null {
  if (version.artifact?.kind === "npm-pack") {
    return version.artifact;
  }
  if (version.sakhapack?.available === true) {
    return version.sakhapack;
  }
  return null;
}

function readArtifactResolverVersion(
  response: SakhaHubPackageArtifactResolverResponse,
  requestedVersion: string,
): SakhaHubArtifactResolverVersion {
  if (
    response.version &&
    typeof response.version === "object" &&
    !Array.isArray(response.version)
  ) {
    return response.version;
  }
  if (typeof response.version === "string" && response.version.trim().length > 0) {
    return { version: response.version.trim() };
  }
  return { version: requestedVersion };
}

function isSakhaHubPackageFamily(
  value: unknown,
): value is NonNullable<SakhaHubPackageVersion["package"]>["family"] {
  return value === "code-plugin" || value === "bundle-plugin" || value === "skill";
}

function normalizeArtifactResolverFiles(
  files: SakhaHubArtifactResolverVersion["files"],
): NonNullable<SakhaHubPackageVersion["version"]>["files"] {
  if (!Array.isArray(files)) {
    return undefined;
  }
  return files as NonNullable<SakhaHubPackageVersion["version"]>["files"];
}

type SakhaHubResolvedArtifactWire = {
  artifactKind?: string | null;
  kind?: string | null;
  artifactSha256?: string | null;
  sha256?: string | null;
  npmIntegrity?: string | null;
  npmShasum?: string | null;
  downloadUrl?: string | null;
};

function resolveTopLevelNpmPackArtifact(
  artifact: SakhaHubResolvedArtifact | null | undefined,
): SakhaHubPackageArtifactSummary | null {
  const wire = artifact as SakhaHubResolvedArtifactWire | null | undefined;
  const artifactKind = wire?.artifactKind ?? wire?.kind;
  if (artifactKind !== "npm-pack") {
    return null;
  }
  if (typeof wire?.npmIntegrity !== "string") {
    return null;
  }
  return {
    kind: "npm-pack",
    format: "tgz",
    sha256: wire.artifactSha256 ?? wire.sha256 ?? null,
    npmIntegrity: wire.npmIntegrity,
    npmShasum: wire.npmShasum ?? null,
    downloadUrl: wire.downloadUrl ?? null,
  };
}

function resolveTopLevelLegacyArchiveVerification(
  artifact: SakhaHubResolvedArtifact | null | undefined,
): SakhaHubArchiveVerification | null {
  const wire = artifact as SakhaHubResolvedArtifactWire | null | undefined;
  const artifactKind = wire?.artifactKind ?? wire?.kind;
  const artifactSha256 = wire?.artifactSha256 ?? wire?.sha256;
  if (artifactKind !== "legacy-zip" || typeof artifactSha256 !== "string") {
    return null;
  }
  const integrity = normalizeSakhaHubSha256Integrity(artifactSha256);
  return integrity ? { kind: "archive-integrity", integrity } : null;
}

export function formatSakhaHubSpecifier(params: { name: string; version?: string }): string {
  return `sakhahub:${params.name}${params.version ? `@${params.version}` : ""}`;
}

function buildSakhaHubInstallFailure(
  error: string,
  code?: SakhaHubInstallErrorCode,
  warning?: string,
  version?: string,
): SakhaHubInstallFailure {
  return {
    ok: false,
    error,
    ...(code ? { code } : {}),
    ...(warning ? { warning } : {}),
    ...(version ? { version } : {}),
  };
}

function isSakhaHubInstallFailure(value: unknown): value is SakhaHubInstallFailure {
  return Boolean(
    value &&
    typeof value === "object" &&
    "ok" in value &&
    Object.is((value as { ok?: unknown }).ok, false) &&
    "error" in value,
  );
}

function mapSakhaHubRequestError(
  error: unknown,
  context: { stage: "package" | "version"; name: string; version?: string },
): SakhaHubInstallFailure {
  if (error instanceof SakhaHubRequestError && error.status === 404) {
    if (context.stage === "package") {
      return buildSakhaHubInstallFailure(
        "Package not found on SakhaHub.",
        SAKHAHUB_INSTALL_ERROR_CODE.PACKAGE_NOT_FOUND,
      );
    }
    return buildSakhaHubInstallFailure(
      `Version not found on SakhaHub: ${context.name}@${context.version ?? "unknown"}.`,
      SAKHAHUB_INSTALL_ERROR_CODE.VERSION_NOT_FOUND,
    );
  }
  return buildSakhaHubInstallFailure(formatErrorMessage(error));
}

function encodeSakhaHubPackagePath(packageName: string): string {
  return packageName
    .split("/")
    .map((part) => encodeURIComponent(part).replaceAll("%40", "@"))
    .join("/");
}

function resolveSakhaHubPluginUrl(params: { baseUrl?: string; packageName: string }): string {
  return `${resolveSakhaHubBaseUrl(params.baseUrl)}/plugins/${encodeSakhaHubPackagePath(params.packageName)}`;
}

function padRight(value: string, width: number): string {
  return `${value}${" ".repeat(Math.max(0, width - visibleWidth(value)))}`;
}

function formatSakhaHubReleaseLabel(packageName: string, version: string): string {
  return `${sanitizeTerminalText(packageName)}@${sanitizeTerminalText(version)}`;
}

function isMissingArtifactResolverRoute(error: unknown): boolean {
  return (
    error instanceof SakhaHubRequestError &&
    error.status === 404 &&
    error.requestPath.endsWith("/artifact")
  );
}

function buildArtifactResolverResponseFromVersion(params: {
  detail: SakhaHubPackageDetail;
  versionDetail: SakhaHubPackageVersion;
}): SakhaHubPackageArtifactResolverResponse {
  const packageDetail = params.detail.package;
  const versionPackage = params.versionDetail.package;
  return {
    package: versionPackage
      ? {
          name: versionPackage.name,
          displayName: versionPackage.displayName,
          family: versionPackage.family,
        }
      : packageDetail
        ? {
            name: packageDetail.name,
            displayName: packageDetail.displayName,
            family: packageDetail.family,
          }
        : null,
    version: params.versionDetail.version,
  };
}

function formatSakhaHubSakhaPackDownloadError(params: {
  error: unknown;
  packageName: string;
  version: string;
}): string {
  const message = formatErrorMessage(params.error);
  if (!(params.error instanceof SakhaHubRequestError)) {
    return message;
  }
  return `SakhaHub artifact download for "${params.packageName}@${params.version}" is not available yet (${message}). Use "npm:${params.packageName}@${params.version}" for launch installs while SakhaHub artifact routing is being rolled out.`;
}

function isSakhaHubArtifactDownloadPolicyBlock(error: unknown): boolean {
  if (!(error instanceof SakhaHubRequestError)) {
    return false;
  }
  const body = normalizeLowercaseStringOrEmpty(error.responseBody);
  return (
    body.includes("blocked from download") ||
    body.includes("download disabled") ||
    body.includes("disabled download") ||
    body.includes("cannot be downloaded") ||
    body.includes("flagged as malicious") ||
    body.includes("malicious") ||
    body.includes("quarantined") ||
    body.includes("quarantine") ||
    body.includes("revoked")
  );
}

function formatSakhaHubArtifactDownloadPolicyBlock(params: {
  error: unknown;
  packageName: string;
  version: string;
}): string {
  return `SakhaHub blocked artifact download for "${params.packageName}@${params.version}"; install was not started. ${formatErrorMessage(params.error)}`;
}

function formatSakhaHubMissingArtifactMetadataError(params: {
  packageName: string;
  version: string;
}): string {
  return `SakhaHub package "${params.packageName}@${params.version}" does not expose a downloadable plugin artifact yet. Use "npm:${params.packageName}@${params.version}" for launch installs while SakhaHub artifact routing is being rolled out.`;
}

function resolveRequestedVersion(params: {
  detail: SakhaHubPackageDetail;
  requestedVersion?: string;
}): string | null {
  if (params.requestedVersion) {
    return params.detail.package?.tags?.[params.requestedVersion] ?? params.requestedVersion;
  }
  return resolveLatestVersionFromPackage(params.detail);
}

function readTrimmedString(value: unknown): string | null {
  return normalizeOptionalString(value) ?? null;
}

function normalizeSakhaHubRelativePath(value: unknown): string | null {
  if (typeof value !== "string" || value.length === 0) {
    return null;
  }
  if (value.trim() !== value || value.includes("\\")) {
    return null;
  }
  if (value.startsWith("/")) {
    return null;
  }
  const segments = value.split("/");
  if (segments.some((segment) => segment.length === 0 || segment === "." || segment === "..")) {
    return null;
  }
  return value;
}

function describeInvalidSakhaHubRelativePath(value: unknown): string {
  if (typeof value !== "string") {
    return `non-string value of type ${typeof value}`;
  }
  if (value.length === 0) {
    return "empty string";
  }
  if (value.trim() !== value) {
    return `path "${value}" has leading or trailing whitespace`;
  }
  if (value.includes("\\")) {
    return `path "${value}" contains backslashes`;
  }
  if (value.startsWith("/")) {
    return `path "${value}" is absolute`;
  }
  const segments = value.split("/");
  if (segments.some((segment) => segment.length === 0)) {
    return `path "${value}" contains an empty segment`;
  }
  if (segments.some((segment) => segment === "." || segment === "..")) {
    return `path "${value}" contains dot segments`;
  }
  return `path "${value}" failed validation for an unknown reason`;
}

function describeInvalidSakhaHubSha256(value: unknown): string {
  if (typeof value !== "string") {
    return `non-string value of type ${typeof value}`;
  }
  if (value.length === 0) {
    return "empty string";
  }
  if (value.trim().length === 0) {
    return "whitespace-only string";
  }
  return `value "${value}" is not a 64-character hexadecimal SHA-256 digest`;
}

function resolveSakhaHubArchiveVerification(
  versionDetail: SakhaHubPackageVersion,
  packageName: string,
  version: string,
): SakhaHubArchiveVerificationResolution {
  const sha256hashValue = versionDetail.version?.sha256hash;
  const sha256hash = readTrimmedString(sha256hashValue);
  const integrity = sha256hash ? normalizeSakhaHubSha256Integrity(sha256hash) : null;
  if (integrity) {
    return {
      ok: true,
      verification: {
        kind: "archive-integrity",
        integrity,
      },
    };
  }
  if (sha256hashValue !== undefined && sha256hashValue !== null) {
    const detail =
      typeof sha256hashValue === "string" && sha256hashValue.trim().length === 0
        ? "empty string"
        : typeof sha256hashValue === "string"
          ? `unrecognized value "${sha256hashValue.trim()}"`
          : `non-string value of type ${typeof sha256hashValue}`;
    return buildSakhaHubInstallFailure(
      `SakhaHub version metadata for "${packageName}@${version}" has an invalid sha256hash (${detail}).`,
      SAKHAHUB_INSTALL_ERROR_CODE.MISSING_ARCHIVE_INTEGRITY,
    );
  }
  const files = versionDetail.version?.files;
  if (!Array.isArray(files) || files.length === 0) {
    return {
      ok: true,
      verification: null,
    };
  }
  const normalizedFiles: SakhaHubFileVerificationEntry[] = [];
  const seenPaths = new Set<string>();
  for (const [index, file] of files.entries()) {
    if (!file || typeof file !== "object") {
      return buildSakhaHubInstallFailure(
        `SakhaHub version metadata for "${packageName}@${version}" has an invalid files[${index}] entry (expected an object, got ${file === null ? "null" : typeof file}).`,
        SAKHAHUB_INSTALL_ERROR_CODE.MISSING_ARCHIVE_INTEGRITY,
      );
    }
    const fileRecord = file as SakhaHubFileEntryLike;
    const filePath = normalizeSakhaHubRelativePath(fileRecord.path);
    const sha256Value = readTrimmedString(fileRecord.sha256);
    const sha256 = sha256Value ? normalizeSakhaHubSha256Hex(sha256Value) : null;
    if (!filePath) {
      return buildSakhaHubInstallFailure(
        `SakhaHub version metadata for "${packageName}@${version}" has an invalid files[${index}].path (${describeInvalidSakhaHubRelativePath(fileRecord.path)}).`,
        SAKHAHUB_INSTALL_ERROR_CODE.MISSING_ARCHIVE_INTEGRITY,
      );
    }
    if (filePath === SAKHAHUB_GENERATED_ARCHIVE_METADATA_FILE) {
      return buildSakhaHubInstallFailure(
        `SakhaHub version metadata for "${packageName}@${version}" must not include generated file "${filePath}" in files[].`,
        SAKHAHUB_INSTALL_ERROR_CODE.MISSING_ARCHIVE_INTEGRITY,
      );
    }
    if (!sha256) {
      return buildSakhaHubInstallFailure(
        `SakhaHub version metadata for "${packageName}@${version}" has an invalid files[${index}].sha256 (${describeInvalidSakhaHubSha256(fileRecord.sha256)}).`,
        SAKHAHUB_INSTALL_ERROR_CODE.MISSING_ARCHIVE_INTEGRITY,
      );
    }
    if (seenPaths.has(filePath)) {
      return buildSakhaHubInstallFailure(
        `SakhaHub version metadata for "${packageName}@${version}" has duplicate files[] path "${filePath}".`,
        SAKHAHUB_INSTALL_ERROR_CODE.MISSING_ARCHIVE_INTEGRITY,
      );
    }
    seenPaths.add(filePath);
    normalizedFiles.push({ path: filePath, sha256 });
  }
  return {
    ok: true,
    verification: {
      kind: "file-list",
      files: normalizedFiles,
    },
  };
}

async function readLimitedSakhaHubArchiveEntry<T>(
  entry: JSZip.JSZipObject,
  limits: SakhaHubArchiveEntryLimits,
  handlers: {
    onChunk: (buffer: Buffer) => void;
    onEnd: () => T;
  },
): Promise<T | SakhaHubInstallFailure> {
  const hintedSize = (entry as JSZipObjectWithSize)["_data"]?.uncompressedSize;
  if (
    typeof hintedSize === "number" &&
    Number.isFinite(hintedSize) &&
    hintedSize > limits.maxEntryBytes
  ) {
    return buildSakhaHubInstallFailure(
      `SakhaHub archive fallback verification rejected "${entry.name}" because it exceeds the per-file size limit.`,
      SAKHAHUB_INSTALL_ERROR_CODE.ARCHIVE_INTEGRITY_MISMATCH,
    );
  }
  let entryBytes = 0;
  return await new Promise<T | SakhaHubInstallFailure>((resolve) => {
    let settled = false;
    const stream = entry.nodeStream("nodebuffer") as NodeJS.ReadableStream & {
      destroy?: (error?: Error) => void;
    };
    stream.on("data", (chunk: Buffer | Uint8Array | string) => {
      if (settled) {
        return;
      }
      const buffer =
        typeof chunk === "string" ? Buffer.from(chunk) : Buffer.from(chunk as Uint8Array);
      entryBytes += buffer.byteLength;
      if (entryBytes > limits.maxEntryBytes) {
        settled = true;
        stream.destroy?.();
        resolve(
          buildSakhaHubInstallFailure(
            `SakhaHub archive fallback verification rejected "${entry.name}" because it exceeds the per-file size limit.`,
            SAKHAHUB_INSTALL_ERROR_CODE.ARCHIVE_INTEGRITY_MISMATCH,
          ),
        );
        return;
      }
      if (!limits.addArchiveBytes(buffer.byteLength)) {
        settled = true;
        stream.destroy?.();
        resolve(
          buildSakhaHubInstallFailure(
            "SakhaHub archive fallback verification exceeded the total extracted-size limit.",
            SAKHAHUB_INSTALL_ERROR_CODE.ARCHIVE_INTEGRITY_MISMATCH,
          ),
        );
        return;
      }
      handlers.onChunk(buffer);
    });
    stream.once("end", () => {
      if (settled) {
        return;
      }
      settled = true;
      resolve(handlers.onEnd());
    });
    stream.once("error", (error: unknown) => {
      if (settled) {
        return;
      }
      settled = true;
      resolve(
        buildSakhaHubInstallFailure(
          error instanceof Error ? error.message : String(error),
          SAKHAHUB_INSTALL_ERROR_CODE.ARCHIVE_INTEGRITY_MISMATCH,
        ),
      );
    });
  });
}

async function readSakhaHubArchiveEntryBuffer(
  entry: JSZip.JSZipObject,
  limits: SakhaHubArchiveEntryLimits,
): Promise<Buffer | SakhaHubInstallFailure> {
  const chunks: Buffer[] = [];
  return await readLimitedSakhaHubArchiveEntry(entry, limits, {
    onChunk(buffer) {
      chunks.push(buffer);
    },
    onEnd() {
      return Buffer.concat(chunks);
    },
  });
}

async function hashSakhaHubArchiveEntry(
  entry: JSZip.JSZipObject,
  limits: SakhaHubArchiveEntryLimits,
): Promise<string | SakhaHubInstallFailure> {
  const digest = createHash("sha256");
  return await readLimitedSakhaHubArchiveEntry(entry, limits, {
    onChunk(buffer) {
      digest.update(buffer);
    },
    onEnd() {
      return digest.digest("hex");
    },
  });
}

function validateSakhaHubArchiveMetaJson(params: {
  packageName: string;
  version: string;
  bytes: Buffer;
}): SakhaHubInstallFailure | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(params.bytes.toString("utf8"));
  } catch {
    return buildSakhaHubInstallFailure(
      `SakhaHub archive contents do not match files[] metadata for "${params.packageName}@${params.version}": _meta.json is not valid JSON.`,
      SAKHAHUB_INSTALL_ERROR_CODE.ARCHIVE_INTEGRITY_MISMATCH,
    );
  }
  if (!parsed || typeof parsed !== "object") {
    return buildSakhaHubInstallFailure(
      `SakhaHub archive contents do not match files[] metadata for "${params.packageName}@${params.version}": _meta.json is not a JSON object.`,
      SAKHAHUB_INSTALL_ERROR_CODE.ARCHIVE_INTEGRITY_MISMATCH,
    );
  }
  const record = parsed as { slug?: unknown; version?: unknown };
  if (record.slug !== params.packageName) {
    return buildSakhaHubInstallFailure(
      `SakhaHub archive contents do not match files[] metadata for "${params.packageName}@${params.version}": _meta.json slug does not match the package name.`,
      SAKHAHUB_INSTALL_ERROR_CODE.ARCHIVE_INTEGRITY_MISMATCH,
    );
  }
  if (record.version !== params.version) {
    return buildSakhaHubInstallFailure(
      `SakhaHub archive contents do not match files[] metadata for "${params.packageName}@${params.version}": _meta.json version does not match the package version.`,
      SAKHAHUB_INSTALL_ERROR_CODE.ARCHIVE_INTEGRITY_MISMATCH,
    );
  }
  return null;
}

function mapSakhaHubArchiveReadFailure(error: unknown): SakhaHubInstallFailure {
  if (error instanceof ArchiveLimitError) {
    if (error.code === ARCHIVE_LIMIT_ERROR_CODE.ENTRY_COUNT_EXCEEDS_LIMIT) {
      return buildSakhaHubInstallFailure(
        "SakhaHub archive fallback verification exceeded the archive entry limit.",
        SAKHAHUB_INSTALL_ERROR_CODE.ARCHIVE_INTEGRITY_MISMATCH,
      );
    }
    if (error.code === ARCHIVE_LIMIT_ERROR_CODE.ARCHIVE_SIZE_EXCEEDS_LIMIT) {
      return buildSakhaHubInstallFailure(
        "SakhaHub archive fallback verification rejected the downloaded archive because it exceeds the ZIP archive size limit.",
        SAKHAHUB_INSTALL_ERROR_CODE.ARCHIVE_INTEGRITY_MISMATCH,
      );
    }
  }
  return buildSakhaHubInstallFailure(
    "SakhaHub archive fallback verification failed while reading the downloaded archive.",
    SAKHAHUB_INSTALL_ERROR_CODE.ARCHIVE_INTEGRITY_MISMATCH,
  );
}

async function verifySakhaHubArchiveFiles(params: {
  archivePath: string;
  packageName: string;
  packageVersion: string;
  files: SakhaHubFileVerificationEntry[];
}): Promise<SakhaHubArchiveFileVerificationResult> {
  try {
    const archiveStat = await fs.stat(params.archivePath);
    if (archiveStat.size > DEFAULT_MAX_ARCHIVE_BYTES_ZIP) {
      return buildSakhaHubInstallFailure(
        "SakhaHub archive fallback verification rejected the downloaded archive because it exceeds the ZIP archive size limit.",
        SAKHAHUB_INSTALL_ERROR_CODE.ARCHIVE_INTEGRITY_MISMATCH,
      );
    }
    const archiveBytes = await fs.readFile(params.archivePath);
    const zip = await loadZipArchiveWithPreflight(archiveBytes, {
      maxArchiveBytes: DEFAULT_MAX_ARCHIVE_BYTES_ZIP,
      maxEntries: DEFAULT_MAX_ENTRIES,
      maxExtractedBytes: DEFAULT_MAX_EXTRACTED_BYTES,
      maxEntryBytes: DEFAULT_MAX_ENTRY_BYTES,
    });
    const actualFiles = new Map<string, string>();
    const validatedGeneratedPaths = new Set<string>();
    let entryCount = 0;
    let extractedBytes = 0;
    const addArchiveBytes = (bytes: number): boolean => {
      extractedBytes += bytes;
      return extractedBytes <= DEFAULT_MAX_EXTRACTED_BYTES;
    };
    for (const entry of Object.values(zip.files as Record<string, JSZip.JSZipObject>)) {
      entryCount += 1;
      if (entryCount > DEFAULT_MAX_ENTRIES) {
        return buildSakhaHubInstallFailure(
          "SakhaHub archive fallback verification exceeded the archive entry limit.",
          SAKHAHUB_INSTALL_ERROR_CODE.ARCHIVE_INTEGRITY_MISMATCH,
        );
      }
      if (entry.dir) {
        continue;
      }
      const relativePath = normalizeSakhaHubRelativePath(entry.name);
      if (!relativePath) {
        return buildSakhaHubInstallFailure(
          `SakhaHub archive contents do not match files[] metadata for "${params.packageName}@${params.packageVersion}": invalid package file path "${entry.name}" (${describeInvalidSakhaHubRelativePath(entry.name)}).`,
          SAKHAHUB_INSTALL_ERROR_CODE.ARCHIVE_INTEGRITY_MISMATCH,
        );
      }
      if (relativePath === SAKHAHUB_GENERATED_ARCHIVE_METADATA_FILE) {
        const metaResult = await readSakhaHubArchiveEntryBuffer(entry, {
          maxEntryBytes: DEFAULT_MAX_ENTRY_BYTES,
          addArchiveBytes,
        });
        if (isSakhaHubInstallFailure(metaResult)) {
          return metaResult;
        }
        const metaFailure = validateSakhaHubArchiveMetaJson({
          packageName: params.packageName,
          version: params.packageVersion,
          bytes: metaResult,
        });
        if (metaFailure) {
          return metaFailure;
        }
        validatedGeneratedPaths.add(relativePath);
        continue;
      }
      const sha256 = await hashSakhaHubArchiveEntry(entry, {
        maxEntryBytes: DEFAULT_MAX_ENTRY_BYTES,
        addArchiveBytes,
      });
      if (typeof sha256 !== "string") {
        return sha256;
      }
      actualFiles.set(relativePath, sha256);
    }
    for (const file of params.files) {
      const actualSha256 = actualFiles.get(file.path);
      if (!actualSha256) {
        return buildSakhaHubInstallFailure(
          `SakhaHub archive contents do not match files[] metadata for "${params.packageName}@${params.packageVersion}": missing "${file.path}".`,
          SAKHAHUB_INSTALL_ERROR_CODE.ARCHIVE_INTEGRITY_MISMATCH,
        );
      }
      if (actualSha256 !== file.sha256) {
        return buildSakhaHubInstallFailure(
          `SakhaHub archive contents do not match files[] metadata for "${params.packageName}@${params.packageVersion}": expected ${file.path} to hash to ${file.sha256}, got ${actualSha256}.`,
          SAKHAHUB_INSTALL_ERROR_CODE.ARCHIVE_INTEGRITY_MISMATCH,
        );
      }
      actualFiles.delete(file.path);
    }
    let unexpectedFile: string | undefined;
    for (const file of actualFiles.keys()) {
      if (unexpectedFile === undefined || file < unexpectedFile) {
        unexpectedFile = file;
      }
    }
    if (unexpectedFile) {
      return buildSakhaHubInstallFailure(
        `SakhaHub archive contents do not match files[] metadata for "${params.packageName}@${params.packageVersion}": unexpected file "${unexpectedFile}".`,
        SAKHAHUB_INSTALL_ERROR_CODE.ARCHIVE_INTEGRITY_MISMATCH,
      );
    }
    return {
      ok: true,
      validatedGeneratedPaths: [...validatedGeneratedPaths].toSorted(),
    };
  } catch (error) {
    return mapSakhaHubArchiveReadFailure(error);
  }
}

async function resolveCompatiblePackageVersion(params: {
  detail: SakhaHubPackageDetail;
  requestedVersion?: string;
  baseUrl?: string;
  token?: string;
  timeoutMs?: number;
}): Promise<({ ok: true } & SakhaHubInstallArtifactDecision) | SakhaHubInstallFailure> {
  const requestedVersion = resolveRequestedVersion(params);
  if (!requestedVersion) {
    return buildSakhaHubInstallFailure(
      `SakhaHub package "${params.detail.package?.name ?? "unknown"}" has no installable version.`,
      SAKHAHUB_INSTALL_ERROR_CODE.NO_INSTALLABLE_VERSION,
    );
  }
  let artifactResponse: SakhaHubPackageArtifactResolverResponse;
  try {
    artifactResponse = await fetchSakhaHubPackageArtifact({
      name: params.detail.package?.name ?? "",
      version: requestedVersion,
      baseUrl: params.baseUrl,
      token: params.token,
      timeoutMs: params.timeoutMs,
    });
  } catch (error) {
    if (isMissingArtifactResolverRoute(error)) {
      try {
        const versionDetail = await fetchSakhaHubPackageVersion({
          name: params.detail.package?.name ?? "",
          version: requestedVersion,
          baseUrl: params.baseUrl,
          token: params.token,
          timeoutMs: params.timeoutMs,
        });
        artifactResponse = buildArtifactResolverResponseFromVersion({
          detail: params.detail,
          versionDetail,
        });
      } catch (versionError) {
        return mapSakhaHubRequestError(versionError, {
          stage: "version",
          name: params.detail.package?.name ?? "unknown",
          version: requestedVersion,
        });
      }
    } else {
      return mapSakhaHubRequestError(error, {
        stage: "version",
        name: params.detail.package?.name ?? "unknown",
        version: requestedVersion,
      });
    }
  }
  const artifactVersion = readArtifactResolverVersion(artifactResponse, requestedVersion);
  const resolvedVersion = normalizeOptionalString(artifactVersion.version) ?? requestedVersion;
  const latestVersion = resolveLatestVersionFromPackage(params.detail);
  // Only fall back to package-level compatibility when the resolved version is the
  // package latest. Older pinned versions should not inherit the latest version's
  // compatibility requirements.
  const packageCompatibilityFallback =
    resolvedVersion === latestVersion ? (params.detail.package?.compatibility ?? null) : null;
  // When the artifact endpoint returns sparse metadata (no compatibility) for a
  // pinned older version, fetch the version endpoint which may have the real
  // version-specific compatibility data.
  let versionEndpointCompatibility: SakhaHubPackageCompatibility | null = null;
  if (!artifactVersion.compatibility && resolvedVersion !== latestVersion) {
    try {
      const selectedVersion = await fetchSakhaHubPackageVersion({
        name: params.detail.package?.name ?? "",
        version: resolvedVersion,
        baseUrl: params.baseUrl,
        token: params.token,
        timeoutMs: params.timeoutMs,
      });
      versionEndpointCompatibility = selectedVersion.version?.compatibility ?? null;
    } catch (error) {
      return mapSakhaHubRequestError(error, {
        stage: "version",
        name: params.detail.package?.name ?? "unknown",
        version: resolvedVersion,
      });
    }
  }
  if (params.detail.package?.family === "skill") {
    return {
      ok: true,
      version: resolvedVersion,
      compatibility:
        artifactVersion.compatibility ??
        versionEndpointCompatibility ??
        packageCompatibilityFallback,
      verification: null,
      sakhapack:
        artifactVersion.sakhapack ?? resolveTopLevelNpmPackArtifact(artifactResponse.artifact),
    };
  }
  const artifactFamily = artifactResponse.package?.family;
  const resolvedFamily: NonNullable<SakhaHubPackageVersion["package"]>["family"] =
    isSakhaHubPackageFamily(artifactFamily)
      ? artifactFamily
      : (params.detail.package?.family ?? "code-plugin");
  const versionRecord: NonNullable<SakhaHubPackageVersion["version"]> = {
    version: resolvedVersion,
    createdAt: typeof artifactVersion.createdAt === "number" ? artifactVersion.createdAt : 0,
    changelog: typeof artifactVersion.changelog === "string" ? artifactVersion.changelog : "",
    distTags: artifactVersion.distTags,
    files: normalizeArtifactResolverFiles(artifactVersion.files),
    sha256hash: artifactVersion.sha256hash,
    compatibility: artifactVersion.compatibility,
    artifact: artifactVersion.artifact,
    sakhapack: artifactVersion.sakhapack ?? undefined,
  };
  const versionDetail: SakhaHubPackageVersion = {
    package: artifactResponse.package
      ? {
          name: artifactResponse.package.name ?? params.detail.package?.name ?? "",
          displayName:
            artifactResponse.package.displayName ?? params.detail.package?.displayName ?? "",
          family: resolvedFamily,
        }
      : null,
    version: versionRecord,
  };
  const sakhapack =
    resolveSakhaHubNpmPackArtifact(versionRecord) ??
    resolveTopLevelNpmPackArtifact(artifactResponse.artifact);
  const verificationState = resolveSakhaHubArchiveVerification(
    versionDetail,
    params.detail.package?.name ?? "unknown",
    resolvedVersion,
  );
  if (!verificationState.ok) {
    if (!resolveSakhaHubSakhaPackArtifactSha256(sakhapack)) {
      return verificationState;
    }
    return {
      ok: true,
      version: resolvedVersion,
      compatibility:
        versionDetail.version?.compatibility ??
        versionEndpointCompatibility ??
        packageCompatibilityFallback,
      verification: null,
      sakhapack,
    };
  }
  const topLevelLegacyVerification = resolveTopLevelLegacyArchiveVerification(
    artifactResponse.artifact,
  );
  return {
    ok: true,
    version: resolvedVersion,
    compatibility:
      versionDetail.version?.compatibility ??
      versionEndpointCompatibility ??
      packageCompatibilityFallback,
    verification: verificationState.verification ?? topLevelLegacyVerification,
    sakhapack,
  };
}

function validateSakhaHubPluginPackage(params: {
  detail: SakhaHubPackageDetail;
  compatibility?: SakhaHubPackageCompatibility | null;
  runtimeVersion: string;
}): SakhaHubInstallFailure | null {
  const pkg = params.detail.package;
  if (!pkg) {
    return buildSakhaHubInstallFailure(
      "Package not found on SakhaHub.",
      SAKHAHUB_INSTALL_ERROR_CODE.PACKAGE_NOT_FOUND,
    );
  }
  if (pkg.family === "skill") {
    const installRef = pkg.ownerHandle ? `@${pkg.ownerHandle}/${pkg.name}` : pkg.name;
    return buildSakhaHubInstallFailure(
      `"${pkg.name}" is a skill. Use "sakha skills install ${installRef}" instead.`,
      SAKHAHUB_INSTALL_ERROR_CODE.SKILL_PACKAGE,
    );
  }
  if (pkg.family !== "code-plugin" && pkg.family !== "bundle-plugin") {
    return buildSakhaHubInstallFailure(
      `Unsupported SakhaHub package family: ${String(pkg.family)}`,
      SAKHAHUB_INSTALL_ERROR_CODE.UNSUPPORTED_FAMILY,
    );
  }
  if (pkg.channel === "private") {
    return buildSakhaHubInstallFailure(
      `"${pkg.name}" is private on SakhaHub and cannot be installed anonymously.`,
      SAKHAHUB_INSTALL_ERROR_CODE.PRIVATE_PACKAGE,
    );
  }

  const compatibility = params.compatibility;
  const runtimeVersion = params.runtimeVersion;
  if (
    compatibility?.pluginApiRange &&
    !satisfiesPluginApiRange(runtimeVersion, compatibility.pluginApiRange)
  ) {
    return buildSakhaHubInstallFailure(
      `Plugin "${pkg.name}" requires plugin API ${compatibility.pluginApiRange}, but this Sakha runtime exposes ${runtimeVersion}.`,
      SAKHAHUB_INSTALL_ERROR_CODE.INCOMPATIBLE_PLUGIN_API,
    );
  }

  if (
    compatibility?.minGatewayVersion &&
    !satisfiesGatewayMinimum(runtimeVersion, compatibility.minGatewayVersion)
  ) {
    return buildSakhaHubInstallFailure(
      `Plugin "${pkg.name}" requires Sakha >=${compatibility.minGatewayVersion}, but this host is ${runtimeVersion}.`,
      SAKHAHUB_INSTALL_ERROR_CODE.INCOMPATIBLE_GATEWAY,
    );
  }
  return null;
}

function logSakhaHubPackageSummary(params: {
  detail: SakhaHubPackageDetail;
  version: string;
  compatibility?: SakhaHubPackageCompatibility | null;
  baseUrl?: string;
  logger?: PluginInstallLogger;
}) {
  const pkg = params.detail.package;
  if (!pkg) {
    return;
  }
  const familyLabel = pkg.family === "code-plugin" ? "plugin" : pkg.family;
  const compatibilityParts = [
    params.compatibility?.pluginApiRange
      ? `pluginApi ${params.compatibility.pluginApiRange}`
      : null,
    params.compatibility?.minGatewayVersion
      ? `minGateway ${params.compatibility.minGatewayVersion}`
      : null,
  ].filter(Boolean);
  const pluginUrl = sanitizeTerminalText(
    resolveSakhaHubPluginUrl({ baseUrl: params.baseUrl, packageName: pkg.name }),
  );
  params.logger?.info?.(
    [
      `  ${padRight("Package", 9)} ${formatSakhaHubReleaseLabel(pkg.name, params.version)}`,
      `  ${padRight("Type", 9)} ${familyLabel}`,
      compatibilityParts.length > 0
        ? `  ${padRight("Requires", 9)} ${compatibilityParts.join(" · ")}`
        : null,
      `  ${padRight("SakhaHub", 9)} ${formatTerminalLink("view plugin", pluginUrl, {
        fallback: pluginUrl,
        ...(params.logger?.terminalLinks !== undefined
          ? { force: params.logger.terminalLinks }
          : {}),
      })}`,
    ]
      .filter((line) => line !== null)
      .join("\n"),
  );
}

export async function installPluginFromSakhaHub(
  params: InstallSafetyOverrides & {
    spec: string;
    baseUrl?: string;
    token?: string;
    logger?: PluginInstallLogger;
    mode?: "install" | "update";
    extensionsDir?: string;
    timeoutMs?: number;
    dryRun?: boolean;
    expectedPluginId?: string;
    env?: RuntimeVersionEnv;
    acknowledgeSakhaHubRisk?: boolean;
    onSakhaHubRisk?: (request: SakhaHubRiskAcknowledgementRequest) => boolean | Promise<boolean>;
  },
): Promise<
  | ({
      ok: true;
    } & Extract<InstallPluginResult, { ok: true }> & {
        sakhahub: SakhaHubPluginInstallRecordFields;
        packageName: string;
      })
  | SakhaHubInstallFailure
  | Extract<InstallPluginResult, { ok: false }>
> {
  const parsed = parseSakhaHubPluginSpec(params.spec);
  if (!parsed?.name) {
    return buildSakhaHubInstallFailure(
      `invalid SakhaHub plugin spec: ${params.spec}`,
      SAKHAHUB_INSTALL_ERROR_CODE.INVALID_SPEC,
    );
  }

  params.logger?.info?.(`Resolving ${formatSakhaHubSpecifier(parsed)}…`);
  let detail: SakhaHubPackageDetail;
  try {
    detail = await fetchSakhaHubPackageDetail({
      name: parsed.name,
      baseUrl: params.baseUrl,
      token: params.token,
      timeoutMs: params.timeoutMs,
    });
  } catch (error) {
    return mapSakhaHubRequestError(error, {
      stage: "package",
      name: parsed.name,
    });
  }
  const versionState = await resolveCompatiblePackageVersion({
    detail,
    requestedVersion: parsed.version,
    baseUrl: params.baseUrl,
    token: params.token,
    timeoutMs: params.timeoutMs,
  });
  if (!versionState.ok) {
    return versionState;
  }
  const runtimeVersion = resolveCompatibilityHostVersion(params.env);
  const validationFailure = validateSakhaHubPluginPackage({
    detail,
    compatibility: versionState.compatibility,
    runtimeVersion,
  });
  if (validationFailure) {
    return validationFailure;
  }
  const expectedSakhaPackSha256 = resolveSakhaHubSakhaPackArtifactSha256(versionState.sakhapack);
  const canonicalPackageName = detail.package?.name ?? parsed.name;
  const officialSakhaHubPackage = detail.package
    ? isDefaultOfficialSakhaHubPackage({ baseUrl: params.baseUrl, pkg: detail.package })
    : false;
  logSakhaHubPackageSummary({
    detail,
    version: versionState.version,
    compatibility: versionState.compatibility,
    baseUrl: params.baseUrl,
    logger: params.logger,
  });
  const trustResult = officialSakhaHubPackage
    ? null
    : await ensureSakhaHubPackageTrustAcknowledged({
        subject: { kind: "plugin", packageName: canonicalPackageName },
        version: versionState.version,
        baseUrl: params.baseUrl,
        token: params.token,
        timeoutMs: params.timeoutMs,
        acknowledgeSakhaHubRisk: params.acknowledgeSakhaHubRisk,
        onSakhaHubRisk: params.onSakhaHubRisk,
        logger: params.logger,
        mode: params.mode,
      });
  if (trustResult && !trustResult.ok) {
    return trustResult;
  }
  if (!versionState.verification && !expectedSakhaPackSha256) {
    return buildSakhaHubInstallFailure(
      formatSakhaHubMissingArtifactMetadataError({
        packageName: canonicalPackageName,
        version: versionState.version,
      }),
      SAKHAHUB_INSTALL_ERROR_CODE.ARTIFACT_UNAVAILABLE,
    );
  }
  const releaseLabel = formatSakhaHubReleaseLabel(canonicalPackageName, versionState.version);

  let archive;
  try {
    archive = await downloadSakhaHubPackageArchive({
      name: canonicalPackageName,
      version: versionState.version,
      artifact: expectedSakhaPackSha256 ? "sakhapack" : "archive",
      baseUrl: params.baseUrl,
      token: params.token,
      timeoutMs: params.timeoutMs,
    });
  } catch (error) {
    if (isSakhaHubArtifactDownloadPolicyBlock(error)) {
      return buildSakhaHubInstallFailure(
        formatSakhaHubArtifactDownloadPolicyBlock({
          error,
          packageName: canonicalPackageName,
          version: versionState.version,
        }),
        SAKHAHUB_INSTALL_ERROR_CODE.SAKHAHUB_DOWNLOAD_BLOCKED,
        undefined,
        versionState.version,
      );
    }
    // Fix-me(sakhahub): remove this npm hint once SakhaHub SakhaPack artifact
    // routing is live for official package installs.
    return buildSakhaHubInstallFailure(
      expectedSakhaPackSha256
        ? formatSakhaHubSakhaPackDownloadError({
            error,
            packageName: canonicalPackageName,
            version: versionState.version,
          })
        : formatErrorMessage(error),
      expectedSakhaPackSha256 &&
        error instanceof SakhaHubRequestError &&
        error.status === 404 &&
        error.requestPath.endsWith("/artifact/download")
        ? SAKHAHUB_INSTALL_ERROR_CODE.ARTIFACT_DOWNLOAD_UNAVAILABLE
        : error instanceof SakhaHubRequestError
          ? SAKHAHUB_INSTALL_ERROR_CODE.ARTIFACT_UNAVAILABLE
          : undefined,
    );
  }
  try {
    if (expectedSakhaPackSha256) {
      const expectedIntegrity = normalizeSakhaHubSha256Integrity(expectedSakhaPackSha256);
      const expectedNpmIntegrity = resolveSakhaHubNpmIntegrity(versionState.sakhapack);
      if (
        archive.artifact !== "sakhapack" ||
        archive.sakhapackHeaderSha256 !== expectedSakhaPackSha256 ||
        archive.sha256Hex !== expectedSakhaPackSha256 ||
        archive.integrity !== expectedIntegrity
      ) {
        return buildSakhaHubInstallFailure(
          `SakhaHub SakhaPack integrity mismatch for "${releaseLabel}": expected ${expectedSakhaPackSha256}, got ${archive.sha256Hex}.`,
          SAKHAHUB_INSTALL_ERROR_CODE.ARCHIVE_INTEGRITY_MISMATCH,
        );
      }
      if (expectedNpmIntegrity && archive.npmIntegrity !== expectedNpmIntegrity) {
        return buildSakhaHubInstallFailure(
          `SakhaHub SakhaPack npm integrity mismatch for "${releaseLabel}": expected ${expectedNpmIntegrity}, got ${archive.npmIntegrity ?? "unknown"}.`,
          SAKHAHUB_INSTALL_ERROR_CODE.ARCHIVE_INTEGRITY_MISMATCH,
        );
      }
      const expectedNpmShasum = resolveSakhaHubNpmShasum(versionState.sakhapack);
      if (expectedNpmShasum && archive.npmShasum !== expectedNpmShasum) {
        return buildSakhaHubInstallFailure(
          `SakhaHub SakhaPack npm shasum mismatch for "${releaseLabel}": expected ${expectedNpmShasum}, got ${archive.npmShasum ?? "unknown"}.`,
          SAKHAHUB_INSTALL_ERROR_CODE.ARCHIVE_INTEGRITY_MISMATCH,
        );
      }
    } else if (versionState.verification?.kind === "archive-integrity") {
      if (archive.integrity !== versionState.verification.integrity) {
        return buildSakhaHubInstallFailure(
          `SakhaHub archive integrity mismatch for "${releaseLabel}": expected ${versionState.verification.integrity}, got ${archive.integrity}.`,
          SAKHAHUB_INSTALL_ERROR_CODE.ARCHIVE_INTEGRITY_MISMATCH,
        );
      }
    } else if (versionState.verification) {
      const validatedPaths = versionState.verification.files
        .map((file) => file.path)
        .toSorted()
        .join(", ");
      const fallbackVerification = await verifySakhaHubArchiveFiles({
        archivePath: archive.archivePath,
        packageName: canonicalPackageName,
        packageVersion: versionState.version,
        files: versionState.verification.files,
      });
      if (!fallbackVerification.ok) {
        return fallbackVerification;
      }
      const validatedGeneratedPaths =
        fallbackVerification.validatedGeneratedPaths.length > 0
          ? ` Validated generated metadata files present in archive: ${fallbackVerification.validatedGeneratedPaths.join(", ")} (JSON parse plus slug/version match only).`
          : "";
      params.logger?.warn?.(
        `SakhaHub package "${releaseLabel}" is missing sha256hash; falling back to files[] verification. Validated files: ${validatedPaths}.${validatedGeneratedPaths}`,
      );
    }
    const sakhahubRegistry = resolveSakhaHubBaseUrl(params.baseUrl);
    const sakhahubAuthority = isDefaultSakhaHubBaseUrl(params.baseUrl) ? "sakha" : "third-party";
    params.logger?.info?.(
      `Downloading ${detail.package?.family === "bundle-plugin" ? "bundle" : "plugin"} ${releaseLabel} from SakhaHub…`,
    );
    const installResult = await installPluginFromArchive({
      archivePath: archive.archivePath,
      dangerouslyForceUnsafeInstall: params.dangerouslyForceUnsafeInstall,
      trustedSourceLinkedOfficialInstall:
        officialSakhaHubPackage || isTrustedSourceLinkedOfficialPackage(detail.package!),
      config: params.config,
      logger: params.logger,
      mode: params.mode,
      extensionsDir: params.extensionsDir,
      timeoutMs: params.timeoutMs,
      dryRun: params.dryRun,
      expectedPluginId: params.expectedPluginId,
      installPolicyRequest: {
        kind: "plugin-archive",
        requestedSpecifier: params.spec,
        source: {
          kind: "sakhahub",
          authority: officialSakhaHubPackage ? "official" : sakhahubAuthority,
          mutable: false,
          network: true,
        },
      },
    });
    if (!installResult.ok) {
      return installResult;
    }

    const pkg = detail.package!;
    const sakhapackFields = normalizeSakhaHubSakhaPackInstallFields(versionState.sakhapack);
    const observedSakhaPackArtifactFields =
      archive.artifact === "sakhapack"
        ? ({
            artifactKind: "npm-pack",
            artifactFormat: "tgz",
            ...(archive.npmIntegrity ? { npmIntegrity: archive.npmIntegrity } : {}),
            ...(archive.npmShasum ? { npmShasum: archive.npmShasum } : {}),
            ...(archive.npmTarballName ? { npmTarballName: archive.npmTarballName } : {}),
          } satisfies Partial<SakhaHubPluginInstallRecordFields>)
        : ({
            artifactKind: "legacy-zip",
            artifactFormat: "zip",
          } satisfies Partial<SakhaHubPluginInstallRecordFields>);
    const expectedTarballName = resolveSakhaHubNpmTarballName(versionState.sakhapack);
    const sakhahubFamily =
      pkg.family === "code-plugin" || pkg.family === "bundle-plugin" ? pkg.family : null;
    if (!sakhahubFamily) {
      return buildSakhaHubInstallFailure(
        `Unsupported SakhaHub package family: ${pkg.family}`,
        SAKHAHUB_INSTALL_ERROR_CODE.UNSUPPORTED_FAMILY,
      );
    }
    return {
      ...installResult,
      packageName: canonicalPackageName,
      sakhahub: {
        source: "sakhahub",
        sakhahubUrl: sakhahubRegistry,
        sakhahubPackage: canonicalPackageName,
        sakhahubFamily,
        sakhahubChannel: pkg.channel,
        version: installResult.version ?? versionState.version,
        // For fallback installs this is the observed download digest, not a
        // server-attested sha256hash from SakhaHub version metadata.
        integrity: archive.integrity,
        resolvedAt: new Date().toISOString(),
        ...sakhapackFields,
        ...observedSakhaPackArtifactFields,
        ...(trustResult ? trustResult.trustInstallRecordFields : {}),
        ...(expectedTarballName && !archive.npmTarballName
          ? { npmTarballName: expectedTarballName }
          : {}),
      },
    };
  } finally {
    await archive.cleanup().catch(() => undefined);
  }
}
