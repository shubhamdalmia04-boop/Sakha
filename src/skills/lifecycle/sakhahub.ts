// SakhaHub lifecycle helpers fetch skill registry metadata and package details.
import fsSync from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import type { SakhaConfig } from "../../config/types.sakha.js";
import { sha256Hex } from "../../infra/crypto-digest.js";
import { formatErrorMessage } from "../../infra/errors.js";
import { pathExists } from "../../infra/fs-safe.js";
import { withExtractedArchiveRoot } from "../../infra/install-flow.js";
import { readJsonIfExists, tryReadJson, writeJson } from "../../infra/json-files.js";
import {
  type SakhaHubTrustErrorCode,
  ensureSakhaHubPackageTrustAcknowledged,
  type SakhaHubRiskAcknowledgementRequest,
} from "../../infra/sakhahub-install-trust.js";
import {
  downloadSakhaHubGitHubSkillArchive,
  downloadSakhaHubSkillArchive,
  downloadSakhaHubSkillArchiveUrl,
  fetchSakhaHubSkillDetail,
  fetchSakhaHubSkillInstallResolution,
  fetchSakhaHubSkillVerification,
  isDefaultSakhaHubBaseUrl,
  reportSakhaHubSkillInstallTelemetry,
  resolveSakhaHubBaseUrl,
  searchSakhaHubSkills,
  type SakhaHubDownloadResult,
  type SakhaHubSkillDetail,
  type SakhaHubSkillInstallResolutionResponse,
  type SakhaHubSkillSearchResult,
  type SakhaHubSkillVerificationResponse,
} from "../../infra/sakhahub.js";
import {
  SAKHAHUB_SKILL_ARCHIVE_ROOT_MARKERS,
  installExtractedSkillRoot,
  normalizeTrackedSkillSlug,
  resolveWorkspaceSkillInstallDir,
  validateRequestedSkillSlug,
} from "./archive-install.js";

const DOT_DIR = ".sakhahub";
const LEGACY_DOT_DIR = ".clawdhub";
const SKILL_ORIGIN_RELATIVE_PATH = path.join(DOT_DIR, "origin.json");
const LOCAL_SKILL_CARD_FILENAME = "skill-card.md";
const LOCAL_SKILL_CARD_MAX_BYTES = 256 * 1024;

type SakhaHubSkillDownloadedArtifactLock = {
  kind: SakhaHubDownloadResult["artifact"];
  sha256: string;
  integrity: string;
};

type SakhaHubSkillFileLock = {
  path: string;
  sha256: string;
};

type SakhaHubSkillVerificationLock = {
  schema: SakhaHubSkillVerificationResponse["schema"];
  ok: boolean;
  decision: SakhaHubSkillVerificationResponse["decision"];
  reasons: string[];
  card?: unknown;
  artifact?: unknown;
  provenance?: unknown;
  security?: unknown;
  signature?: unknown;
};

type SakhaHubSkillLockEntry = {
  version: string;
  installedAt: number;
  registry?: string;
  ownerHandle?: string;
  sourceUrl?: string;
  artifact?: SakhaHubSkillDownloadedArtifactLock;
  skillFile?: SakhaHubSkillFileLock;
  verification?: SakhaHubSkillVerificationLock;
};

type SakhaHubSkillOrigin = {
  version: 1;
  registry: string;
  slug: string;
  ownerHandle?: string;
  installedVersion: string;
  installedAt: number;
  sourceUrl?: string;
  artifact?: SakhaHubSkillDownloadedArtifactLock;
  skillFile?: SakhaHubSkillFileLock;
};

type SakhaHubSkillsLockfile = {
  version: 1;
  skills: Record<string, SakhaHubSkillLockEntry>;
};

export type SakhaHubSkillsLockfileStatusRead =
  | { kind: "found"; lock: SakhaHubSkillsLockfile; path: string }
  | { kind: "missing" }
  | { kind: "malformed"; path: string; error: string };

export type SakhaHubSkillStatusLink =
  | {
      status: "linked";
      valid: true;
      registry: string;
      slug: string;
      ownerHandle?: string;
      installedVersion: string;
      installedAt: number;
      originPath: string;
      lockPath: string;
      sourceUrl?: string;
      artifact?: SakhaHubSkillDownloadedArtifactLock;
      skillFile?: SakhaHubSkillFileLock;
    }
  | {
      status: "invalid";
      valid: false;
      reason: string;
      registry?: string;
      slug?: string;
      installedVersion?: string;
      installedAt?: number;
      originPath?: string;
      lockPath?: string;
    };

export type LocalSkillCardStatus = {
  present: true;
  path: string;
  sizeBytes: number;
};

type LocalSkillCardRead = LocalSkillCardStatus & {
  content?: string;
};

type InstallSakhaHubSkillResult =
  | {
      ok: true;
      slug: string;
      version: string;
      targetDir: string;
      detail?: SakhaHubSkillDetail;
      warning?: string;
    }
  | { ok: false; error: string; code?: SakhaHubTrustErrorCode; version?: string; warning?: string };

type UpdateSakhaHubSkillResult =
  | {
      ok: true;
      slug: string;
      previousVersion: string | null;
      version: string;
      changed: boolean;
      targetDir: string;
      warning?: string;
    }
  | { ok: false; error: string; code?: SakhaHubTrustErrorCode; version?: string; warning?: string };

type Logger = {
  info?: (message: string) => void;
  warn?: (message: string) => void;
  terminalLinks?: boolean;
};

type SakhaHubSkillRef = {
  slug: string;
  ownerHandle?: string;
};

const SAKHAHUB_OWNER_HANDLE_PATTERN = /^[a-z0-9](?:[a-z0-9._-]{0,38}[a-z0-9])?$/;

function normalizeSakhaHubOwnerHandle(raw: string): string {
  const ownerHandle = raw.trim().toLowerCase();
  if (!SAKHAHUB_OWNER_HANDLE_PATTERN.test(ownerHandle)) {
    throw new Error(`Invalid SakhaHub owner handle: ${raw}`);
  }
  return ownerHandle;
}

function parseRequestedSakhaHubSkillRef(raw: string): SakhaHubSkillRef {
  const value = raw.trim();
  if (!value.startsWith("@")) {
    return { slug: validateRequestedSkillSlug(value) };
  }
  const parts = value.slice(1).split("/");
  if (parts.length !== 2) {
    throw new Error(`Invalid SakhaHub skill reference: ${raw}`);
  }
  const [owner, slug] = parts;
  if (!owner || !slug) {
    throw new Error(`Invalid SakhaHub skill reference: ${raw}`);
  }
  return {
    ownerHandle: normalizeSakhaHubOwnerHandle(owner),
    slug: validateRequestedSkillSlug(slug),
  };
}

function formatSakhaHubSkillRef(ref: SakhaHubSkillRef): string {
  return ref.ownerHandle ? `@${ref.ownerHandle}/${ref.slug}` : ref.slug;
}

async function resolveRequestedUpdateSlug(params: {
  workspaceDir: string;
  requestedSlug: string;
  lock: SakhaHubSkillsLockfile;
}): Promise<string> {
  const requested = params.requestedSlug.trim();
  const requestedRef = requested.startsWith("@")
    ? parseRequestedSakhaHubSkillRef(requested)
    : { slug: normalizeTrackedSkillSlug(requested) };
  const trackedSlug = requestedRef.slug;
  const trackedTargetDir = resolveWorkspaceSkillInstallDir(params.workspaceDir, trackedSlug);
  const trackedOrigin = await readSakhaHubSkillOrigin(trackedTargetDir);
  const trackedLockEntry = params.lock.skills[trackedSlug];
  if (trackedOrigin || trackedLockEntry) {
    const trackedOwnerHandle = trackedOrigin?.ownerHandle ?? trackedLockEntry?.ownerHandle;
    if (requestedRef.ownerHandle && trackedOwnerHandle !== requestedRef.ownerHandle) {
      const trackedRef = trackedOwnerHandle ? `@${trackedOwnerHandle}/${trackedSlug}` : trackedSlug;
      throw new Error(
        `Skill "${trackedSlug}" is tracked as ${trackedRef}, not @${requestedRef.ownerHandle}/${trackedSlug}.`,
      );
    }
    return trackedSlug;
  }
  return validateRequestedSkillSlug(requestedRef.slug);
}

type SakhaHubInstallParams = {
  workspaceDir: string;
  slug: string;
  ownerHandle?: string;
  version?: string;
  baseUrl?: string;
  force?: boolean;
  forceInstall?: boolean;
  acknowledgeSakhaHubRisk?: boolean;
  onSakhaHubRisk?: (request: SakhaHubRiskAcknowledgementRequest) => boolean | Promise<boolean>;
  logger?: Logger;
  config?: SakhaConfig;
};

type SakhaHubOfficialFlagContainer = {
  channel?: unknown;
  official?: unknown;
  isOfficial?: unknown;
};

function hasOfficialSakhaHubFlag(value: SakhaHubOfficialFlagContainer | null | undefined): boolean {
  return value?.channel === "official" || value?.official === true || value?.isOfficial === true;
}

function isDefaultOfficialSakhaHubSkillSource(params: {
  baseUrl?: string;
  detail?: SakhaHubSkillDetail;
  resolution?: Extract<SakhaHubSkillInstallResolutionResponse, { ok: true }>;
}): boolean {
  if (!isDefaultSakhaHubBaseUrl(params.baseUrl)) {
    return false;
  }
  return (
    hasOfficialSakhaHubFlag(params.detail?.skill) ||
    hasOfficialSakhaHubFlag(params.detail?.owner) ||
    hasOfficialSakhaHubFlag(params.resolution) ||
    (params.resolution?.installKind === "archive" &&
      hasOfficialSakhaHubFlag(params.resolution.archive))
  );
}

async function fetchDefaultSakhaHubSkillDetailIfOfficial(params: {
  baseUrl?: string;
  slug: string;
  ownerHandle?: string;
}): Promise<SakhaHubSkillDetail | undefined> {
  if (!isDefaultSakhaHubBaseUrl(params.baseUrl)) {
    return undefined;
  }
  try {
    const detail = await fetchSakhaHubSkillDetail({
      slug: params.slug,
      ...(params.ownerHandle ? { ownerHandle: params.ownerHandle } : {}),
      baseUrl: params.baseUrl,
    });
    return isDefaultOfficialSakhaHubSkillSource({ baseUrl: params.baseUrl, detail })
      ? detail
      : undefined;
  } catch {
    return undefined;
  }
}

type TrackedUpdateTarget =
  | {
      ok: true;
      slug: string;
      ownerHandle?: string;
      baseUrl?: string;
      previousVersion: string | null;
    }
  | {
      ok: false;
      slug: string;
      error: string;
    };

type SakhaHubSkillVerificationResolutionSource = "installed" | "registry";
type SakhaHubSkillVerificationSelector = "installed-version" | "version" | "tag" | "latest";

type SakhaHubSkillVerificationTargetResult =
  | {
      ok: true;
      slug: string;
      ownerHandle?: string;
      baseUrl: string;
      version: string | undefined;
      tag: string | undefined;
      resolution: {
        source: SakhaHubSkillVerificationResolutionSource;
        selector: SakhaHubSkillVerificationSelector;
        registry: string;
        skillDir: string | undefined;
        installedVersion: string | undefined;
      };
    }
  | {
      ok: false;
      error: string;
    };

async function readSakhaHubSkillsLockfile(workspaceDir: string): Promise<SakhaHubSkillsLockfile> {
  const candidates = [
    path.join(workspaceDir, DOT_DIR, "lock.json"),
    path.join(workspaceDir, LEGACY_DOT_DIR, "lock.json"),
  ];
  for (const candidate of candidates) {
    try {
      const raw = await tryReadJson<Partial<SakhaHubSkillsLockfile>>(candidate);
      if (raw?.version === 1 && raw.skills && typeof raw.skills === "object") {
        return {
          version: 1,
          skills: raw.skills,
        };
      }
    } catch {
      // ignore
    }
  }
  return { version: 1, skills: {} };
}

async function writeSakhaHubSkillsLockfile(
  workspaceDir: string,
  lockfile: SakhaHubSkillsLockfile,
): Promise<void> {
  const targetPath = path.join(workspaceDir, DOT_DIR, "lock.json");
  await writeJson(targetPath, lockfile, { trailingNewline: true });
}

function readJsonIfExistsSync(
  candidate: string,
): { exists: false } | { exists: true; value: unknown } {
  try {
    return { exists: true, value: JSON.parse(fsSync.readFileSync(candidate, "utf8")) };
  } catch (err) {
    if (err && typeof err === "object" && "code" in err && err.code === "ENOENT") {
      return { exists: false };
    }
    throw err;
  }
}

function normalizeStoredRegistry(registry: string): string {
  const trimmed = registry.trim();
  return trimmed.replace(/\/+$/, "") || trimmed;
}

function readRealPathSync(candidate: string): string | undefined {
  try {
    return fsSync.realpathSync.native(candidate);
  } catch {
    return undefined;
  }
}

function normalizeOptionalStringValue(raw: unknown): string | undefined {
  return typeof raw === "string" && raw.trim() ? raw.trim() : undefined;
}

function asRecord(raw: unknown): Record<string, unknown> | undefined {
  return raw && typeof raw === "object" && !Array.isArray(raw)
    ? (raw as Record<string, unknown>)
    : undefined;
}

function normalizeGitHubRepoName(raw: unknown): string | undefined {
  const repo = normalizeOptionalStringValue(raw);
  if (!repo) {
    return undefined;
  }
  const parts = repo.split("/");
  if (parts.length !== 2 || parts.some((part) => !/^[A-Za-z0-9._-]+$/.test(part))) {
    return undefined;
  }
  return repo;
}

function normalizeGitHubCommitSegment(raw: unknown): string | undefined {
  const commit = normalizeOptionalStringValue(raw);
  if (!commit || !/^[0-9a-f]{40}$/i.test(commit)) {
    return undefined;
  }
  return commit;
}

function buildGitHubTreeUrl(params: { repo: string; commit: string; sourcePath?: string }): string {
  const [owner, name] = params.repo.split("/") as [string, string];
  const pathParts = params.sourcePath ? params.sourcePath.split("/") : [];
  const segments = [owner, name, "tree", params.commit, ...pathParts];
  return `https://github.com/${segments.map(encodeURIComponent).join("/")}`;
}

export function readVerifiedSakhaHubSkillSourceUrl(raw: unknown): string | undefined {
  const provenance = asRecord(raw);
  // Only this SakhaHub variant is server-resolved; other provenance metadata
  // must not become a trusted source link.
  if (provenance?.source !== "server-resolved-github-import") {
    return undefined;
  }
  const repo = normalizeGitHubRepoName(provenance.repo);
  const commit = normalizeGitHubCommitSegment(provenance.commit);
  if (!repo || !commit) {
    return undefined;
  }
  const pathValue = normalizeOptionalStringValue(provenance.path);
  let sourcePath: string | undefined;
  if (pathValue) {
    try {
      sourcePath = normalizeGitHubSourcePath(pathValue);
    } catch {
      return undefined;
    }
  }
  return buildGitHubTreeUrl({ repo, commit, ...(sourcePath ? { sourcePath } : {}) });
}

function readInstallResolutionSourceUrl(
  resolution: Extract<SakhaHubSkillInstallResolutionResponse, { ok: true }> | undefined,
): string | undefined {
  if (resolution?.installKind !== "github") {
    return undefined;
  }
  return normalizeOptionalStringValue(resolution.github.sourceUrl);
}

function buildDownloadedArtifactLock(
  archive: SakhaHubDownloadResult,
): SakhaHubSkillDownloadedArtifactLock {
  return {
    kind: archive.artifact,
    sha256: archive.sha256Hex,
    integrity: archive.integrity,
  };
}

function buildInstallTelemetrySkills(
  skills: SakhaHubSkillsLockfile["skills"],
): Record<string, { version: string; installedAt: number; registry?: string }> {
  return Object.fromEntries(
    Object.entries(skills).map(([slug, entry]) => [
      slug,
      {
        version: entry.version,
        installedAt: entry.installedAt,
        ...(entry.registry ? { registry: entry.registry } : {}),
      },
    ]),
  );
}

function snapshotSakhaHubSkillVerification(
  verification: SakhaHubSkillVerificationResponse,
): SakhaHubSkillVerificationLock {
  return {
    schema: verification.schema,
    ok: verification.ok,
    decision: verification.decision,
    reasons: [...verification.reasons],
    ...(verification.card !== undefined ? { card: verification.card } : {}),
    ...(verification.artifact !== undefined ? { artifact: verification.artifact } : {}),
    ...(verification.provenance !== undefined ? { provenance: verification.provenance } : {}),
    ...(verification.security !== undefined ? { security: verification.security } : {}),
    ...(verification.signature !== undefined ? { signature: verification.signature } : {}),
  };
}

async function fetchInstallVerificationLock(params: {
  slug: string;
  ownerHandle?: string;
  version?: string;
  baseUrl?: string;
}): Promise<SakhaHubSkillVerificationLock | undefined> {
  try {
    const verification = await fetchSakhaHubSkillVerification({
      slug: params.slug,
      ...(params.ownerHandle ? { ownerHandle: params.ownerHandle } : {}),
      version: params.version,
      baseUrl: params.baseUrl,
    });
    return snapshotSakhaHubSkillVerification(verification);
  } catch {
    return undefined;
  }
}

async function readInstalledSkillFileLock(
  skillDir: string,
): Promise<SakhaHubSkillFileLock | undefined> {
  for (const marker of SAKHAHUB_SKILL_ARCHIVE_ROOT_MARKERS) {
    const candidate = path.join(skillDir, marker);
    try {
      const content = await fs.readFile(candidate);
      return {
        path: marker,
        sha256: sha256Hex(content),
      };
    } catch {
      continue;
    }
  }
  return undefined;
}

export function readSakhaHubSkillsLockfileStatusSync(
  workspaceDir: string,
): SakhaHubSkillsLockfileStatusRead {
  const candidates = [
    path.join(workspaceDir, DOT_DIR, "lock.json"),
    path.join(workspaceDir, LEGACY_DOT_DIR, "lock.json"),
  ];
  for (const candidate of candidates) {
    let raw: Partial<SakhaHubSkillsLockfile> | null;
    try {
      const read = readJsonIfExistsSync(candidate);
      if (!read.exists) {
        continue;
      }
      raw = read.value as Partial<SakhaHubSkillsLockfile>;
    } catch (err) {
      return {
        kind: "malformed",
        path: candidate,
        error: formatErrorMessage(err),
      };
    }
    if (raw?.version === 1 && raw.skills && typeof raw.skills === "object") {
      return {
        kind: "found",
        path: candidate,
        lock: {
          version: 1,
          skills: raw.skills,
        },
      };
    }
    return {
      kind: "malformed",
      path: candidate,
      error: "expected version 1 lockfile with skills",
    };
  }
  return { kind: "missing" };
}

function normalizeOptionalSelector(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function normalizeDownloadedArtifactLock(
  raw: unknown,
): SakhaHubSkillDownloadedArtifactLock | undefined {
  if (!raw || typeof raw !== "object") {
    return undefined;
  }
  const candidate = raw as Partial<SakhaHubSkillDownloadedArtifactLock>;
  if (
    (candidate.kind === "archive" || candidate.kind === "sakhapack") &&
    isNonEmptyString(candidate.sha256) &&
    isNonEmptyString(candidate.integrity)
  ) {
    return {
      kind: candidate.kind,
      sha256: candidate.sha256,
      integrity: candidate.integrity,
    };
  }
  return undefined;
}

function normalizeSkillFileLock(raw: unknown): SakhaHubSkillFileLock | undefined {
  if (!raw || typeof raw !== "object") {
    return undefined;
  }
  const candidate = raw as Partial<SakhaHubSkillFileLock>;
  if (isNonEmptyString(candidate.path) && isNonEmptyString(candidate.sha256)) {
    return { path: candidate.path, sha256: candidate.sha256 };
  }
  return undefined;
}

function normalizeSakhaHubSkillOrigin(
  raw: Partial<SakhaHubSkillOrigin> | null,
): SakhaHubSkillOrigin | null {
  if (
    raw?.version === 1 &&
    typeof raw.registry === "string" &&
    raw.registry.trim().length > 0 &&
    typeof raw.slug === "string" &&
    raw.slug.trim().length > 0 &&
    typeof raw.installedVersion === "string" &&
    raw.installedVersion.trim().length > 0 &&
    typeof raw.installedAt === "number"
  ) {
    const sourceUrl = normalizeOptionalStringValue((raw as { sourceUrl?: unknown }).sourceUrl);
    const ownerHandleRaw = normalizeOptionalStringValue(
      (raw as { ownerHandle?: unknown }).ownerHandle,
    );
    let ownerHandle: string | undefined;
    if (ownerHandleRaw) {
      try {
        ownerHandle = normalizeSakhaHubOwnerHandle(ownerHandleRaw);
      } catch {
        return null;
      }
    }
    const artifact = normalizeDownloadedArtifactLock((raw as { artifact?: unknown }).artifact);
    const skillFile = normalizeSkillFileLock((raw as { skillFile?: unknown }).skillFile);
    return {
      version: 1,
      registry: normalizeStoredRegistry(raw.registry),
      slug: raw.slug,
      ...(ownerHandle ? { ownerHandle } : {}),
      installedVersion: raw.installedVersion,
      installedAt: raw.installedAt,
      ...(sourceUrl ? { sourceUrl } : {}),
      ...(artifact ? { artifact } : {}),
      ...(skillFile ? { skillFile } : {}),
    };
  }
  return null;
}

async function readSakhaHubSkillOrigin(skillDir: string): Promise<SakhaHubSkillOrigin | null> {
  const candidates = [
    path.join(skillDir, DOT_DIR, "origin.json"),
    path.join(skillDir, LEGACY_DOT_DIR, "origin.json"),
  ];
  for (const candidate of candidates) {
    try {
      const raw = await tryReadJson<Partial<SakhaHubSkillOrigin>>(candidate);
      const origin = normalizeSakhaHubSkillOrigin(raw);
      if (origin) {
        return origin;
      }
    } catch {
      // ignore
    }
  }
  return null;
}

function readSakhaHubSkillOriginStatusSync(skillDir: string): StrictOriginReadResult {
  const candidates = [
    path.join(skillDir, DOT_DIR, "origin.json"),
    path.join(skillDir, LEGACY_DOT_DIR, "origin.json"),
  ];
  for (const candidate of candidates) {
    let raw: Partial<SakhaHubSkillOrigin> | null;
    try {
      const read = readJsonIfExistsSync(candidate);
      if (!read.exists) {
        continue;
      }
      raw = read.value as Partial<SakhaHubSkillOrigin>;
    } catch (err) {
      return {
        kind: "malformed",
        path: candidate,
        error: formatErrorMessage(err),
      };
    }
    const origin = normalizeSakhaHubSkillOrigin(raw);
    if (origin) {
      return { kind: "found", origin, path: candidate };
    }
    return {
      kind: "malformed",
      path: candidate,
      error: "expected version 1 origin with registry, slug, installedVersion, and installedAt",
    };
  }
  return { kind: "missing" };
}

type StrictOriginReadResult =
  | { kind: "found"; origin: SakhaHubSkillOrigin; path: string }
  | { kind: "missing" }
  | { kind: "malformed"; path: string; error: string };

async function readSakhaHubSkillOriginStrict(skillDir: string): Promise<StrictOriginReadResult> {
  const candidates = [
    path.join(skillDir, DOT_DIR, "origin.json"),
    path.join(skillDir, LEGACY_DOT_DIR, "origin.json"),
  ];
  for (const candidate of candidates) {
    let raw: Partial<SakhaHubSkillOrigin> | null;
    try {
      raw = await readJsonIfExists<Partial<SakhaHubSkillOrigin>>(candidate);
    } catch (err) {
      return {
        kind: "malformed",
        path: candidate,
        error: formatErrorMessage(err),
      };
    }
    if (!raw) {
      continue;
    }
    const origin = normalizeSakhaHubSkillOrigin(raw);
    if (origin) {
      return { kind: "found", origin, path: candidate };
    }
    return {
      kind: "malformed",
      path: candidate,
      error: "expected version 1 origin with registry, slug, installedVersion, and installedAt",
    };
  }
  return { kind: "missing" };
}

export function resolveSakhaHubSkillStatusLinkSync(params: {
  workspaceDir: string;
  skillDir: string;
  skillKey: string;
  lockRead?: SakhaHubSkillsLockfileStatusRead;
}): SakhaHubSkillStatusLink | undefined {
  const originRead = readSakhaHubSkillOriginStatusSync(params.skillDir);
  const lockRead = params.lockRead ?? readSakhaHubSkillsLockfileStatusSync(params.workspaceDir);

  if (originRead.kind === "missing") {
    let trackedSlug: string;
    try {
      trackedSlug = normalizeTrackedSkillSlug(params.skillKey);
    } catch {
      return undefined;
    }
    const locked = lockRead.kind === "found" ? lockRead.lock.skills[trackedSlug] : undefined;
    if (!locked) {
      return undefined;
    }
    return {
      status: "invalid",
      valid: false,
      reason: `Skill "${trackedSlug}" is tracked by the workspace SakhaHub lockfile but is missing local SakhaHub origin metadata.`,
      slug: trackedSlug,
      installedVersion: locked.version,
      installedAt: locked.installedAt,
      registry: normalizeStoredRegistry(locked.registry ?? resolveSakhaHubBaseUrl()),
      lockPath: lockRead.kind === "found" ? lockRead.path : undefined,
    };
  }

  if (originRead.kind === "malformed") {
    return {
      status: "invalid",
      valid: false,
      reason: `Malformed SakhaHub origin metadata at ${originRead.path}: ${originRead.error}`,
      originPath: originRead.path,
      lockPath: lockRead.kind === "found" ? lockRead.path : undefined,
    };
  }

  let trackedSlug: string;
  try {
    trackedSlug = normalizeTrackedSkillSlug(originRead.origin.slug);
  } catch (err) {
    return {
      status: "invalid",
      valid: false,
      reason: `Invalid SakhaHub origin slug "${originRead.origin.slug}": ${formatErrorMessage(err)}`,
      registry: originRead.origin.registry,
      slug: originRead.origin.slug,
      installedVersion: originRead.origin.installedVersion,
      installedAt: originRead.origin.installedAt,
      originPath: originRead.path,
      lockPath: lockRead.kind === "found" ? lockRead.path : undefined,
    };
  }

  if (lockRead.kind === "missing") {
    return {
      status: "invalid",
      valid: false,
      reason: `Skill "${trackedSlug}" has SakhaHub origin metadata but is not tracked by the workspace SakhaHub lockfile.`,
      registry: originRead.origin.registry,
      slug: trackedSlug,
      installedVersion: originRead.origin.installedVersion,
      installedAt: originRead.origin.installedAt,
      originPath: originRead.path,
    };
  }
  if (lockRead.kind === "malformed") {
    return {
      status: "invalid",
      valid: false,
      reason: `Malformed workspace SakhaHub lockfile at ${lockRead.path}: ${lockRead.error}`,
      registry: originRead.origin.registry,
      slug: trackedSlug,
      installedVersion: originRead.origin.installedVersion,
      installedAt: originRead.origin.installedAt,
      originPath: originRead.path,
      lockPath: lockRead.path,
    };
  }
  const locked = lockRead.lock.skills[trackedSlug];
  if (!locked) {
    return {
      status: "invalid",
      valid: false,
      reason: `Skill "${trackedSlug}" has SakhaHub origin metadata but is not tracked by the workspace SakhaHub lockfile.`,
      registry: originRead.origin.registry,
      slug: trackedSlug,
      installedVersion: originRead.origin.installedVersion,
      installedAt: originRead.origin.installedAt,
      originPath: originRead.path,
      lockPath: lockRead.path,
    };
  }
  const expectedSkillDir = resolveWorkspaceSkillInstallDir(params.workspaceDir, trackedSlug);
  const expectedSkillDirRealPath = readRealPathSync(expectedSkillDir);
  const actualSkillDirRealPath = readRealPathSync(params.skillDir);
  if (!expectedSkillDirRealPath || actualSkillDirRealPath !== expectedSkillDirRealPath) {
    return {
      status: "invalid",
      valid: false,
      reason: `Skill "${trackedSlug}" SakhaHub origin metadata is not in the expected SakhaHub install directory.`,
      registry: originRead.origin.registry,
      slug: trackedSlug,
      installedVersion: originRead.origin.installedVersion,
      installedAt: originRead.origin.installedAt,
      originPath: originRead.path,
      lockPath: lockRead.path,
    };
  }
  const originRegistry = normalizeStoredRegistry(originRead.origin.registry);
  const lockedRegistry =
    locked.registry === undefined ? originRegistry : normalizeStoredRegistry(locked.registry);
  const lockedSourceUrl = normalizeOptionalStringValue(locked.sourceUrl);
  const lockedOwnerHandle = normalizeOptionalStringValue(locked.ownerHandle);
  const lockedArtifact = normalizeDownloadedArtifactLock(locked.artifact);
  const lockedSkillFile = normalizeSkillFileLock(locked.skillFile);
  const provenanceMatches =
    originRead.origin.ownerHandle === lockedOwnerHandle &&
    originRead.origin.sourceUrl === lockedSourceUrl &&
    originRead.origin.artifact?.kind === lockedArtifact?.kind &&
    originRead.origin.artifact?.sha256 === lockedArtifact?.sha256 &&
    originRead.origin.artifact?.integrity === lockedArtifact?.integrity &&
    originRead.origin.skillFile?.path === lockedSkillFile?.path &&
    originRead.origin.skillFile?.sha256 === lockedSkillFile?.sha256;
  // A linked status is a trust signal. Only expose provenance when both
  // install records agree, so a one-sided origin edit cannot become trusted.
  if (
    locked.version !== originRead.origin.installedVersion ||
    locked.installedAt !== originRead.origin.installedAt ||
    lockedRegistry !== originRegistry ||
    !provenanceMatches
  ) {
    return {
      status: "invalid",
      valid: false,
      reason: `Skill "${trackedSlug}" SakhaHub origin metadata does not match the workspace SakhaHub lockfile.`,
      registry: lockedRegistry,
      slug: trackedSlug,
      installedVersion: originRead.origin.installedVersion,
      installedAt: originRead.origin.installedAt,
      originPath: originRead.path,
      lockPath: lockRead.path,
    };
  }
  return {
    status: "linked",
    valid: true,
    registry: lockedRegistry,
    slug: trackedSlug,
    ...(lockedOwnerHandle ? { ownerHandle: lockedOwnerHandle } : {}),
    installedVersion: locked.version,
    installedAt: locked.installedAt,
    originPath: originRead.path,
    lockPath: lockRead.path,
    ...(lockedSourceUrl ? { sourceUrl: lockedSourceUrl } : {}),
    ...(lockedArtifact ? { artifact: lockedArtifact } : {}),
    ...(lockedSkillFile ? { skillFile: lockedSkillFile } : {}),
  };
}

export function resolveLocalSkillCardStatusSync(
  skillDir: string,
): LocalSkillCardStatus | undefined {
  return readLocalSkillCardSync(skillDir);
}

function isPathInsideDir(child: string, parent: string): boolean {
  const relative = path.relative(parent, child);
  return (
    relative === "" ||
    (relative.length > 0 && !relative.startsWith("..") && !path.isAbsolute(relative))
  );
}

function readLocalSkillCardSync(
  skillDir: string,
  includeContent = false,
): LocalSkillCardRead | undefined {
  const cardPath = path.join(skillDir, LOCAL_SKILL_CARD_FILENAME);
  let lstat: fsSync.Stats;
  try {
    lstat = fsSync.lstatSync(cardPath);
  } catch (err) {
    if (err && typeof err === "object" && "code" in err && err.code === "ENOENT") {
      return undefined;
    }
    return undefined;
  }
  if (!lstat.isFile() || lstat.size > LOCAL_SKILL_CARD_MAX_BYTES) {
    return undefined;
  }
  let fd: number | undefined;
  try {
    const rootRealPath = fsSync.realpathSync.native(skillDir);
    const cardRealPath = fsSync.realpathSync.native(cardPath);
    if (!isPathInsideDir(cardRealPath, rootRealPath)) {
      return undefined;
    }
    const noFollowFlag = fsSync.constants.O_NOFOLLOW ?? 0;
    fd = fsSync.openSync(cardPath, fsSync.constants.O_RDONLY | noFollowFlag);
    const fdStat = fsSync.fstatSync(fd);
    if (!fdStat.isFile() || fdStat.size > LOCAL_SKILL_CARD_MAX_BYTES) {
      return undefined;
    }
    const result: LocalSkillCardRead = {
      present: true,
      path: cardPath,
      sizeBytes: fdStat.size,
    };
    if (includeContent) {
      result.content = fsSync.readFileSync(fd, "utf8");
    }
    return result;
  } catch {
    return undefined;
  } finally {
    if (fd !== undefined) {
      try {
        fsSync.closeSync(fd);
      } catch {
        // ignore close errors while reporting the card as unavailable
      }
    }
  }
}

export function readLocalSkillCardContentSync(skillDir: string): string | undefined {
  return readLocalSkillCardSync(skillDir, true)?.content;
}

async function writeSakhaHubSkillOrigin(
  skillDir: string,
  origin: SakhaHubSkillOrigin,
): Promise<void> {
  const targetPath = path.join(skillDir, SKILL_ORIGIN_RELATIVE_PATH);
  await writeJson(targetPath, origin, { trailingNewline: true });
}

export async function searchSkillsFromSakhaHub(params: {
  query?: string;
  limit?: number;
  baseUrl?: string;
}): Promise<SakhaHubSkillSearchResult[]> {
  return await searchSakhaHubSkills({
    query: params.query?.trim() || "*",
    limit: params.limit,
    baseUrl: params.baseUrl,
  });
}

export async function resolveSakhaHubSkillVerificationTarget(params: {
  workspaceDir: string;
  slug: string;
  version?: string;
  tag?: string;
  baseUrl?: string;
}): Promise<SakhaHubSkillVerificationTargetResult> {
  try {
    const version = normalizeOptionalSelector(params.version);
    const tag = normalizeOptionalSelector(params.tag);
    if (version && tag) {
      return { ok: false, error: "Use either --version or --tag." };
    }

    const requestedRef = parseRequestedSakhaHubSkillRef(params.slug);
    const trackedSlug = requestedRef.slug;
    const skillDir = resolveWorkspaceSkillInstallDir(params.workspaceDir, trackedSlug);
    const originRead = await readSakhaHubSkillOriginStrict(skillDir);
    if (originRead.kind === "malformed") {
      return {
        ok: false,
        error: `Malformed SakhaHub origin metadata at ${originRead.path}: ${originRead.error}`,
      };
    }

    if (originRead.kind === "found") {
      const lock = await readSakhaHubSkillsLockfile(params.workspaceDir);
      const locked = lock.skills[trackedSlug];
      if (!locked) {
        return {
          ok: false,
          error: `Skill "${trackedSlug}" has SakhaHub origin metadata but is not tracked by the workspace SakhaHub lockfile. Reinstall it from SakhaHub before verifying it as an installed SakhaHub skill.`,
        };
      }
      const originSlug = normalizeTrackedSkillSlug(originRead.origin.slug);
      if (originSlug !== trackedSlug) {
        return {
          ok: false,
          error: `Skill "${trackedSlug}" has SakhaHub origin metadata for "${originRead.origin.slug}". Reinstall it from SakhaHub before verifying it as an installed SakhaHub skill.`,
        };
      }
      const originRegistry = normalizeStoredRegistry(originRead.origin.registry);
      const lockedRegistry =
        locked.registry === undefined ? originRegistry : normalizeStoredRegistry(locked.registry);
      const lockedOwnerHandle = normalizeOptionalStringValue(locked.ownerHandle);
      if (
        locked.version !== originRead.origin.installedVersion ||
        locked.installedAt !== originRead.origin.installedAt ||
        lockedRegistry !== originRegistry ||
        originRead.origin.ownerHandle !== lockedOwnerHandle
      ) {
        return {
          ok: false,
          error: `Skill "${trackedSlug}" SakhaHub origin metadata does not match the workspace SakhaHub lockfile. Reinstall it from SakhaHub before verifying it as an installed SakhaHub skill.`,
        };
      }
      if (requestedRef.ownerHandle && lockedOwnerHandle !== requestedRef.ownerHandle) {
        const trackedRef = lockedOwnerHandle ? `@${lockedOwnerHandle}/${trackedSlug}` : trackedSlug;
        return {
          ok: false,
          error: `Skill "${trackedSlug}" is tracked as ${trackedRef}, not @${requestedRef.ownerHandle}/${trackedSlug}.`,
        };
      }
      const selector: SakhaHubSkillVerificationSelector = version
        ? "version"
        : tag
          ? "tag"
          : "installed-version";
      return {
        ok: true,
        slug: trackedSlug,
        ...(lockedOwnerHandle ? { ownerHandle: lockedOwnerHandle } : {}),
        baseUrl: lockedRegistry,
        version: version ?? (tag ? undefined : locked.version),
        tag,
        resolution: {
          source: "installed",
          selector,
          registry: lockedRegistry,
          skillDir,
          installedVersion: locked.version,
        },
      };
    }

    const lockRead = readSakhaHubSkillsLockfileStatusSync(params.workspaceDir);
    if (lockRead.kind === "malformed") {
      return {
        ok: false,
        error: `Malformed workspace SakhaHub lockfile at ${lockRead.path}: ${lockRead.error}`,
      };
    }
    if (lockRead.kind === "found" && lockRead.lock.skills[trackedSlug]) {
      return {
        ok: false,
        error: `Skill "${trackedSlug}" is tracked by the workspace SakhaHub lockfile but is missing SakhaHub origin metadata. Reinstall it from SakhaHub before verifying it as an installed SakhaHub skill.`,
      };
    }

    const registry = resolveSakhaHubBaseUrl(params.baseUrl);
    const selector: SakhaHubSkillVerificationSelector = version
      ? "version"
      : tag
        ? "tag"
        : "latest";
    return {
      ok: true,
      slug: requestedRef.slug,
      ...(requestedRef.ownerHandle ? { ownerHandle: requestedRef.ownerHandle } : {}),
      baseUrl: registry,
      version,
      tag,
      resolution: {
        source: "registry",
        selector,
        registry,
        skillDir: undefined,
        installedVersion: undefined,
      },
    };
  } catch (err) {
    return { ok: false, error: formatErrorMessage(err) };
  }
}

async function resolveInstallVersion(params: {
  slug: string;
  ownerHandle?: string;
  version?: string;
  baseUrl?: string;
}): Promise<{ detail: SakhaHubSkillDetail; version: string }> {
  const detail = await fetchSakhaHubSkillDetail({
    slug: params.slug,
    ...(params.ownerHandle ? { ownerHandle: params.ownerHandle } : {}),
    baseUrl: params.baseUrl,
  });
  if (!detail.skill) {
    throw new Error(`Skill "${params.slug}" not found on SakhaHub.`);
  }
  const resolvedVersion = params.version ?? detail.latestVersion?.version;
  if (!resolvedVersion) {
    throw new Error(`Skill "${params.slug}" has no installable version.`);
  }
  return {
    detail,
    version: resolvedVersion,
  };
}

function normalizeGitHubSourcePath(raw: string): string {
  const parts = raw.replaceAll("\\", "/").split("/").filter(Boolean);
  if (parts.length === 0 || parts.some((part) => part === "." || part === "..")) {
    throw new Error(`Invalid GitHub skill source path: ${raw}`);
  }
  return parts.join("/");
}

function resolveGitHubSkillSourceDir(repoRoot: string, sourcePath: string): string {
  const normalized = normalizeGitHubSourcePath(sourcePath);
  return path.join(repoRoot, ...normalized.split("/"));
}

async function installArchiveResolution(params: {
  workspaceDir: string;
  slug: string;
  ownerHandle?: string;
  version: string;
  archivePath: string;
  registry: string;
  authority: "official" | "sakha" | "third-party";
  force?: boolean;
  logger?: Logger;
  config?: SakhaConfig;
}) {
  return await withExtractedArchiveRoot({
    archivePath: params.archivePath,
    tempDirPrefix: "sakha-skill-sakhahub-",
    timeoutMs: 120_000,
    rootMarkers: SAKHAHUB_SKILL_ARCHIVE_ROOT_MARKERS,
    onExtracted: async (rootDir) =>
      await installExtractedSkillRoot({
        workspaceDir: params.workspaceDir,
        slug: params.slug,
        extractedRoot: rootDir,
        mode: params.force ? "update" : "install",
        logger: params.logger,
        policy: {
          config: params.config,
          installId: "sakhahub",
          origin: {
            type: "sakhahub",
            registry: params.registry,
            slug: params.slug,
            ...(params.ownerHandle ? { ownerHandle: params.ownerHandle } : {}),
            version: params.version,
          },
          source: {
            kind: "sakhahub",
            authority: params.authority,
            mutable: false,
            network: true,
          },
          requestedSpecifier: `sakhahub:${formatSakhaHubSkillRef(params)}@${params.version}`,
        },
        rootMarkers: SAKHAHUB_SKILL_ARCHIVE_ROOT_MARKERS,
      }),
  });
}

async function installGitHubResolution(params: {
  workspaceDir: string;
  slug: string;
  ownerHandle?: string;
  sourcePath: string;
  archivePath: string;
  registry: string;
  authority: "official" | "third-party";
  repo: string;
  commit: string;
  force?: boolean;
  logger?: Logger;
  config?: SakhaConfig;
}) {
  return await withExtractedArchiveRoot({
    archivePath: params.archivePath,
    tempDirPrefix: "sakha-skill-sakhahub-github-",
    timeoutMs: 120_000,
    onExtracted: async (repoRoot) =>
      await installExtractedSkillRoot({
        workspaceDir: params.workspaceDir,
        slug: params.slug,
        extractedRoot: resolveGitHubSkillSourceDir(repoRoot, params.sourcePath),
        mode: params.force ? "update" : "install",
        logger: params.logger,
        policy: {
          config: params.config,
          installId: "sakhahub",
          origin: {
            type: "sakhahub",
            registry: params.registry,
            slug: params.slug,
            ...(params.ownerHandle ? { ownerHandle: params.ownerHandle } : {}),
            version: params.commit,
            repo: params.repo,
            path: params.sourcePath,
            commit: params.commit,
          },
          source: {
            kind: "git",
            authority: params.authority,
            mutable: false,
            network: true,
          },
          requestedSpecifier: `sakhahub:${formatSakhaHubSkillRef(params)}@${params.commit}`,
        },
        rootMarkers: SAKHAHUB_SKILL_ARCHIVE_ROOT_MARKERS,
      }),
  });
}

function assertInstallResolutionAllowed(
  resolution: SakhaHubSkillInstallResolutionResponse,
): Extract<SakhaHubSkillInstallResolutionResponse, { ok: true }> {
  if (resolution.ok) {
    return resolution;
  }
  if (resolution.reason === "ambiguous_slug") {
    const message = resolution.message ? ` ${resolution.message}` : "";
    throw new Error(
      `Skill "${resolution.slug}" is ambiguous on SakhaHub. Install an owner-qualified skill, for example: sakha skills install @owner/${resolution.slug}.${message}`,
    );
  }
  throw new Error(resolution.message || `Skill "${resolution.slug}" is not installable.`);
}

async function ensureSakhaHubSkillTrustAcknowledged(
  params: SakhaHubInstallParams & {
    version: string;
    skipSakhaHubTrustCheck?: boolean;
  },
): Promise<
  | { ok: true; warning?: string }
  | { ok: false; error: string; code?: SakhaHubTrustErrorCode; warning?: string }
> {
  if (params.skipSakhaHubTrustCheck) {
    return { ok: true };
  }
  const result = await ensureSakhaHubPackageTrustAcknowledged({
    subject: {
      kind: "skill",
      packageName: params.slug,
      ...(params.ownerHandle ? { ownerHandle: params.ownerHandle } : {}),
    },
    version: params.version,
    baseUrl: params.baseUrl,
    acknowledgeSakhaHubRisk: params.acknowledgeSakhaHubRisk,
    onSakhaHubRisk: params.onSakhaHubRisk,
    logger: params.logger,
    mode: params.force ? "update" : "install",
  });
  return result.ok
    ? { ok: true, ...(result.warning ? { warning: result.warning } : {}) }
    : {
        ok: false,
        error: result.error,
        ...(result.code ? { code: result.code } : {}),
        ...(result.warning ? { warning: result.warning } : {}),
      };
}

async function performSakhaHubSkillInstall(
  params: SakhaHubInstallParams,
): Promise<InstallSakhaHubSkillResult> {
  try {
    const targetDir = resolveWorkspaceSkillInstallDir(params.workspaceDir, params.slug);
    const registry = resolveSakhaHubBaseUrl(params.baseUrl);
    const sakhahubAuthority = isDefaultSakhaHubBaseUrl(params.baseUrl) ? "sakha" : "third-party";
    if (!params.force && (await pathExists(targetDir))) {
      return {
        ok: false,
        error: `Skill already exists at ${targetDir}. Re-run with force/update.`,
      };
    }

    let version!: string;
    let detail: SakhaHubSkillDetail | undefined;
    let latestResolution: Extract<SakhaHubSkillInstallResolutionResponse, { ok: true }> | undefined;
    let install: Awaited<ReturnType<typeof installArchiveResolution>>;
    let trustWarning: string | undefined;
    let officialSakhaHubSkill = false;

    let archive: SakhaHubDownloadResult;
    if (params.version) {
      const resolved = await resolveInstallVersion({
        slug: params.slug,
        ...(params.ownerHandle ? { ownerHandle: params.ownerHandle } : {}),
        version: params.version,
        baseUrl: params.baseUrl,
      });
      detail = resolved.detail;
      version = resolved.version;
      officialSakhaHubSkill = isDefaultOfficialSakhaHubSkillSource({
        baseUrl: params.baseUrl,
        detail,
      });
      const trust = await ensureSakhaHubSkillTrustAcknowledged({
        ...params,
        version,
        skipSakhaHubTrustCheck: officialSakhaHubSkill,
      });
      if (!trust.ok) {
        return { ...trust, version };
      }
      trustWarning = trust.warning;
      params.logger?.info?.(`Downloading ${params.slug}@${version} from SakhaHub…`);
      archive = await downloadSakhaHubSkillArchive({
        slug: params.slug,
        ...(params.ownerHandle ? { ownerHandle: params.ownerHandle } : {}),
        version,
        baseUrl: params.baseUrl,
      });
    } else {
      latestResolution = assertInstallResolutionAllowed(
        await fetchSakhaHubSkillInstallResolution({
          slug: params.slug,
          ...(params.ownerHandle ? { ownerHandle: params.ownerHandle } : {}),
          baseUrl: params.baseUrl,
          ...(params.forceInstall ? { forceInstall: true } : {}),
        }),
      );
      const resolutionOfficialSakhaHubSkill = isDefaultOfficialSakhaHubSkillSource({
        baseUrl: params.baseUrl,
        resolution: latestResolution,
      });
      detail = resolutionOfficialSakhaHubSkill
        ? undefined
        : await fetchDefaultSakhaHubSkillDetailIfOfficial({
            baseUrl: params.baseUrl,
            slug: params.slug,
            ...(params.ownerHandle ? { ownerHandle: params.ownerHandle } : {}),
          });
      if (latestResolution.installKind === "github") {
        version = latestResolution.github.commit;
        officialSakhaHubSkill = isDefaultOfficialSakhaHubSkillSource({
          baseUrl: params.baseUrl,
          detail,
          resolution: latestResolution,
        });
        // GitHub-backed SakhaHub skills are commit resolutions, not SakhaHub skill
        // release versions; the install resolver owns their scan/force policy.
        params.logger?.info?.(`Downloading ${params.slug}@${version} from GitHub…`);
        archive = await downloadSakhaHubGitHubSkillArchive({
          repo: latestResolution.github.repo,
          commit: latestResolution.github.commit,
        });
      } else {
        version = latestResolution.archive.version;
        officialSakhaHubSkill = isDefaultOfficialSakhaHubSkillSource({
          baseUrl: params.baseUrl,
          detail,
          resolution: latestResolution,
        });
        const trust = await ensureSakhaHubSkillTrustAcknowledged({
          ...params,
          version,
          skipSakhaHubTrustCheck: officialSakhaHubSkill,
        });
        if (!trust.ok) {
          return { ...trust, version };
        }
        trustWarning = trust.warning;
        params.logger?.info?.(`Downloading ${params.slug}@${version} from SakhaHub…`);
        archive = await downloadSakhaHubSkillArchiveUrl({
          url: latestResolution.archive.downloadUrl,
          baseUrl: params.baseUrl,
        });
      }
    }
    try {
      if (!params.version) {
        if (!latestResolution) {
          throw new Error(`Skill "${params.slug}" has no install resolution.`);
        }
        install =
          latestResolution.installKind === "github"
            ? await installGitHubResolution({
                workspaceDir: params.workspaceDir,
                slug: params.slug,
                ...(params.ownerHandle ? { ownerHandle: params.ownerHandle } : {}),
                sourcePath: latestResolution.github.path,
                archivePath: archive.archivePath,
                registry,
                authority: officialSakhaHubSkill ? "official" : "third-party",
                repo: latestResolution.github.repo,
                commit: latestResolution.github.commit,
                force: params.force,
                logger: params.logger,
                config: params.config,
              })
            : await installArchiveResolution({
                workspaceDir: params.workspaceDir,
                slug: params.slug,
                ...(params.ownerHandle ? { ownerHandle: params.ownerHandle } : {}),
                version,
                archivePath: archive.archivePath,
                registry,
                authority: officialSakhaHubSkill ? "official" : sakhahubAuthority,
                force: params.force,
                logger: params.logger,
                config: params.config,
              });
      } else {
        install = await installArchiveResolution({
          workspaceDir: params.workspaceDir,
          slug: params.slug,
          ...(params.ownerHandle ? { ownerHandle: params.ownerHandle } : {}),
          version,
          archivePath: archive.archivePath,
          registry,
          authority: officialSakhaHubSkill ? "official" : sakhahubAuthority,
          force: params.force,
          logger: params.logger,
          config: params.config,
        });
      }
      if (!install.ok) {
        return { ok: false, error: install.error };
      }

      const installedAt = Date.now();
      const artifact = buildDownloadedArtifactLock(archive);
      const verificationVersion =
        latestResolution?.installKind === "github" && !params.version ? undefined : version;
      const [skillFile, verification] = await Promise.all([
        readInstalledSkillFileLock(install.targetDir),
        fetchInstallVerificationLock({
          slug: params.slug,
          ...(params.ownerHandle ? { ownerHandle: params.ownerHandle } : {}),
          version: verificationVersion,
          baseUrl: params.baseUrl,
        }),
      ]);
      const sourceUrl =
        readInstallResolutionSourceUrl(latestResolution) ??
        readVerifiedSakhaHubSkillSourceUrl(verification?.provenance);
      await writeSakhaHubSkillOrigin(install.targetDir, {
        version: 1,
        registry: resolveSakhaHubBaseUrl(params.baseUrl),
        slug: params.slug,
        ...(params.ownerHandle ? { ownerHandle: params.ownerHandle } : {}),
        installedVersion: version,
        installedAt,
        ...(sourceUrl ? { sourceUrl } : {}),
        artifact,
        ...(skillFile ? { skillFile } : {}),
      });
      const lock = await readSakhaHubSkillsLockfile(params.workspaceDir);
      lock.skills[params.slug] = {
        version,
        installedAt,
        registry: resolveSakhaHubBaseUrl(params.baseUrl),
        ...(params.ownerHandle ? { ownerHandle: params.ownerHandle } : {}),
        ...(sourceUrl ? { sourceUrl } : {}),
        artifact,
        ...(skillFile ? { skillFile } : {}),
        ...(verification ? { verification } : {}),
      };
      await writeSakhaHubSkillsLockfile(params.workspaceDir, lock);
      await reportSakhaHubSkillInstallTelemetry({
        baseUrl: params.baseUrl,
        root: params.workspaceDir,
        skills: buildInstallTelemetrySkills(lock.skills),
      }).catch(() => undefined);

      return {
        ok: true,
        slug: params.slug,
        version,
        targetDir: install.targetDir,
        ...(detail ? { detail } : {}),
        ...(trustWarning ? { warning: trustWarning } : {}),
      };
    } finally {
      await archive.cleanup().catch(() => undefined);
    }
  } catch (err) {
    return {
      ok: false,
      error: formatErrorMessage(err),
    };
  }
}

async function installRequestedSkillFromSakhaHub(
  params: SakhaHubInstallParams,
): Promise<InstallSakhaHubSkillResult> {
  try {
    const ref = parseRequestedSakhaHubSkillRef(params.slug);
    return await performSakhaHubSkillInstall({
      ...params,
      slug: ref.slug,
      ...(ref.ownerHandle ? { ownerHandle: ref.ownerHandle } : {}),
    });
  } catch (err) {
    return {
      ok: false,
      error: formatErrorMessage(err),
    };
  }
}

async function installTrackedSkillFromSakhaHub(
  params: SakhaHubInstallParams,
): Promise<InstallSakhaHubSkillResult> {
  try {
    return await performSakhaHubSkillInstall({
      ...params,
      slug: normalizeTrackedSkillSlug(params.slug),
    });
  } catch (err) {
    return {
      ok: false,
      error: formatErrorMessage(err),
    };
  }
}

async function resolveTrackedUpdateTarget(params: {
  workspaceDir: string;
  slug: string;
  lock: SakhaHubSkillsLockfile;
  baseUrl?: string;
}): Promise<TrackedUpdateTarget> {
  const targetDir = resolveWorkspaceSkillInstallDir(params.workspaceDir, params.slug);
  const origin = (await readSakhaHubSkillOrigin(targetDir)) ?? null;
  if (!origin && !params.lock.skills[params.slug]) {
    return {
      ok: false,
      slug: params.slug,
      error: `Skill "${params.slug}" is not tracked as a SakhaHub install.`,
    };
  }
  const lockEntry = params.lock.skills[params.slug];
  const ownerHandle = origin?.ownerHandle ?? lockEntry?.ownerHandle;
  return {
    ok: true,
    slug: params.slug,
    ...(ownerHandle ? { ownerHandle } : {}),
    baseUrl: origin?.registry ?? params.baseUrl,
    previousVersion: origin?.installedVersion ?? lockEntry?.version ?? null,
  };
}

export async function installSkillFromSakhaHub(params: {
  workspaceDir: string;
  slug: string;
  version?: string;
  baseUrl?: string;
  force?: boolean;
  forceInstall?: boolean;
  acknowledgeSakhaHubRisk?: boolean;
  onSakhaHubRisk?: (request: SakhaHubRiskAcknowledgementRequest) => boolean | Promise<boolean>;
  logger?: Logger;
  config?: SakhaConfig;
}): Promise<InstallSakhaHubSkillResult> {
  return await installRequestedSkillFromSakhaHub(params);
}

export async function updateSkillsFromSakhaHub(params: {
  workspaceDir: string;
  slug?: string;
  baseUrl?: string;
  forceInstall?: boolean;
  acknowledgeSakhaHubRisk?: boolean;
  onSakhaHubRisk?: (request: SakhaHubRiskAcknowledgementRequest) => boolean | Promise<boolean>;
  logger?: Logger;
  config?: SakhaConfig;
}): Promise<UpdateSakhaHubSkillResult[]> {
  const lock = await readSakhaHubSkillsLockfile(params.workspaceDir);
  const slugs = params.slug
    ? [
        await resolveRequestedUpdateSlug({
          workspaceDir: params.workspaceDir,
          requestedSlug: params.slug,
          lock,
        }),
      ]
    : Object.keys(lock.skills).map((slug) => normalizeTrackedSkillSlug(slug));
  const results: UpdateSakhaHubSkillResult[] = [];
  for (const slug of slugs) {
    const tracked = await resolveTrackedUpdateTarget({
      workspaceDir: params.workspaceDir,
      slug,
      lock,
      baseUrl: params.baseUrl,
    });
    if (!tracked.ok) {
      results.push({
        ok: false,
        error: tracked.error,
      });
      continue;
    }
    const install = await installTrackedSkillFromSakhaHub({
      workspaceDir: params.workspaceDir,
      slug: tracked.slug,
      ...(tracked.ownerHandle ? { ownerHandle: tracked.ownerHandle } : {}),
      baseUrl: tracked.baseUrl,
      force: true,
      forceInstall: params.forceInstall,
      acknowledgeSakhaHubRisk: params.acknowledgeSakhaHubRisk,
      onSakhaHubRisk: params.onSakhaHubRisk,
      logger: params.logger,
      config: params.config,
    });
    if (!install.ok) {
      results.push(install);
      continue;
    }
    results.push({
      ok: true,
      slug: tracked.slug,
      previousVersion: tracked.previousVersion,
      version: install.version,
      changed: tracked.previousVersion !== install.version,
      targetDir: install.targetDir,
      ...(install.warning ? { warning: install.warning } : {}),
    });
  }
  return results;
}

export async function readTrackedSakhaHubSkillSlugs(workspaceDir: string): Promise<string[]> {
  const lock = await readSakhaHubSkillsLockfile(workspaceDir);
  return Object.keys(lock.skills).toSorted();
}

export async function untrackSakhaHubSkill(workspaceDir: string, slug: string): Promise<void> {
  const trackedSlug = normalizeTrackedSkillSlug(slug);
  const lock = await readSakhaHubSkillsLockfile(workspaceDir);
  if (!lock.skills[trackedSlug]) {
    return;
  }
  delete lock.skills[trackedSlug];
  await writeSakhaHubSkillsLockfile(workspaceDir, lock);
}
