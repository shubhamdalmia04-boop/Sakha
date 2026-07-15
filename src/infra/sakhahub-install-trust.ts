// Shared SakhaHub exact-release trust gate for plugin and skill installs.
import { normalizeOptionalString } from "@sakha/normalization-core/string-coerce";
import { stripAnsi, visibleWidth } from "../../packages/terminal-core/src/ansi.js";
import { sanitizeTerminalText } from "../../packages/terminal-core/src/safe-text.js";
import { formatTerminalLink } from "../../packages/terminal-core/src/terminal-link.js";
import { theme } from "../../packages/terminal-core/src/theme.js";
import { formatErrorMessage } from "./errors.js";
import {
  fetchSakhaHubPackageSecurity,
  fetchSakhaHubSkillVerification,
  fetchSakhaHubSkillSecurityVerdicts,
  resolveSakhaHubBaseUrl,
  type SakhaHubPackageSecurityResponse,
  type SakhaHubPackageSecurityTrust,
  type SakhaHubSkillSecurityVerdictItem,
  type SakhaHubSkillVerificationResponse,
} from "./sakhahub.js";

export const SAKHAHUB_TRUST_ERROR_CODE = {
  SAKHAHUB_SECURITY_UNAVAILABLE: "sakhahub_security_unavailable",
  SAKHAHUB_RISK_ACKNOWLEDGEMENT_REQUIRED: "sakhahub_risk_acknowledgement_required",
  SAKHAHUB_DOWNLOAD_BLOCKED: "sakhahub_download_blocked",
} as const;

export type SakhaHubTrustErrorCode =
  (typeof SAKHAHUB_TRUST_ERROR_CODE)[keyof typeof SAKHAHUB_TRUST_ERROR_CODE];

export type SakhaHubRiskAcknowledgementRequest = {
  packageName: string;
  version: string;
  trust: SakhaHubPackageSecurityTrust;
  acknowledgementKind: "confirm" | "type-package";
  warning: string;
};

export type SakhaHubTrustInstallRecordFields = {
  sakhahubTrustDisposition: "clean" | "review-recommended" | "review-required" | "blocked";
  sakhahubTrustScanStatus?: string;
  sakhahubTrustModerationState?: string;
  sakhahubTrustReasons?: string[];
  sakhahubTrustPending?: true;
  sakhahubTrustStale?: true;
  sakhahubTrustCheckedAt: string;
  sakhahubTrustAcknowledgedAt?: string;
};

export type SakhaHubTrustAcceptedResult = {
  ok: true;
  trustInstallRecordFields: SakhaHubTrustInstallRecordFields;
  warning?: string;
};

export type SakhaHubTrustFailure = {
  ok: false;
  error: string;
  code?: SakhaHubTrustErrorCode;
  warning?: string;
  version?: string;
};

type SakhaHubInstallLogger = {
  warn?: (message: string) => void;
  terminalLinks?: boolean;
};

type SakhaHubTrustSubject = {
  kind: "plugin" | "skill";
  packageName: string;
  ownerHandle?: string;
};

type SakhaHubSkillSecurityLinks = {
  subject: string;
  security: string;
};

type SakhaHubPluginSecurityLinks = {
  subject: string;
  sakhascan: string;
};

type SakhaHubSecurityLinks = SakhaHubSkillSecurityLinks | SakhaHubPluginSecurityLinks;
type SakhaHubFetchedSubjectSecurity = {
  security: SakhaHubPackageSecurityResponse;
  links?: {
    subject?: string;
    security?: string;
  };
};

const SAKHAHUB_RISK_MODERATION_STATES = new Set(["blocked", "quarantined", "revoked"]);
const SAKHAHUB_BLOCKING_MODERATION_STATES = new Set(["blocked", "quarantined", "revoked"]);
const SAKHAHUB_SAFE_MODERATION_STATES = new Set(["", "approved"]);
const SAKHAHUB_NON_RISK_SCAN_STATUSES = new Set(["pending", "scan_pending", "stale", "stale_scan"]);
const SAKHAHUB_NON_RISK_REASONS = new Set([
  "pending",
  "pending_scan",
  "scan:pending",
  "scan_pending",
  "stale",
  "scan:stale",
  "stale_scan",
]);
const SAKHAHUB_NON_SECURITY_SKILL_VERIFY_REASONS = new Set(["card.missing", "card_missing"]);
const SAKHAHUB_EVIDENCE_LABEL_WIDTH = 15;
const SAKHAHUB_RAW_LINK_LABEL_WIDTH = 16;

function normalizeSakhaHubTrustToken(value: string | null | undefined): string {
  return normalizeOptionalString(value)?.toLowerCase() ?? "";
}

function formatSakhaHubTrustStatus(label: string, token: string): string {
  return token ? `${label} is ${token}` : `${label} is missing`;
}

function formatSakhaHubReasonCode(reason: string): string {
  const normalized = normalizeSakhaHubTrustToken(reason);
  switch (normalized) {
    case "scan:malicious":
      return "malicious behavior detected";
    case "static:malicious":
      return "malicious behavior detected";
    case "payload_strings":
      return "suspicious payload strings";
    case "security.status_not_clean":
      return "security status is not clean";
    case "skill.not_found":
      return "skill was not found";
    case "version.not_found":
      return "skill version was not found";
    case "scan:pending":
    case "pending_scan":
    case "scan_pending":
      return "scan pending";
    case "scan:stale":
    case "stale_scan":
      return "scan data stale";
    default:
      return reason;
  }
}

type SakhaHubTrustAssessment = {
  disposition: SakhaHubTrustInstallRecordFields["sakhahubTrustDisposition"];
  riskReasons: string[];
  notices: string[];
};

function isPendingOrStaleTrustWarning(trust: SakhaHubPackageSecurityTrust): boolean {
  return trust.pending || trust.stale;
}

function isNonRiskScanStatus(trust: SakhaHubPackageSecurityTrust, scanStatus: string): boolean {
  return isPendingOrStaleTrustWarning(trust) && SAKHAHUB_NON_RISK_SCAN_STATUSES.has(scanStatus);
}

function isNonRiskReason(trust: SakhaHubPackageSecurityTrust, reason: string): boolean {
  return isPendingOrStaleTrustWarning(trust) && SAKHAHUB_NON_RISK_REASONS.has(reason);
}

function resolveSakhaHubRiskReasons(trust: SakhaHubPackageSecurityTrust): string[] {
  const reasons: string[] = [];
  if (trust.blockedFromDownload) {
    reasons.push("Download disabled by SakhaHub for this release");
  }
  const scanStatus = normalizeSakhaHubTrustToken(trust.scanStatus);
  if (scanStatus !== "clean" && !isNonRiskScanStatus(trust, scanStatus)) {
    reasons.push(formatSakhaHubTrustStatus("security scan status", scanStatus));
  }
  const moderationState = normalizeSakhaHubTrustToken(trust.moderationState);
  if (
    SAKHAHUB_RISK_MODERATION_STATES.has(moderationState) ||
    !SAKHAHUB_SAFE_MODERATION_STATES.has(moderationState)
  ) {
    reasons.push(formatSakhaHubTrustStatus("moderation state", moderationState));
  }
  for (const reason of trust.reasons) {
    const normalized = normalizeSakhaHubTrustToken(reason);
    if (normalized && !isNonRiskReason(trust, normalized)) {
      reasons.push(formatSakhaHubReasonCode(reason));
    }
  }
  return reasons;
}

function resolveSakhaHubTrustStatusNotices(trust: SakhaHubPackageSecurityTrust): string[] {
  const notices: string[] = [];
  if (trust.pending) {
    notices.push("security scan is pending");
  }
  if (trust.stale) {
    notices.push("scan data is stale");
  }
  for (const reason of trust.reasons) {
    const normalized = normalizeSakhaHubTrustToken(reason);
    if (normalized && isNonRiskReason(trust, normalized)) {
      notices.push(formatSakhaHubReasonCode(reason));
    }
  }
  return notices;
}

function isBlockingSakhaHubTrust(trust: SakhaHubPackageSecurityTrust): boolean {
  if (trust.blockedFromDownload) {
    return true;
  }
  if (normalizeSakhaHubTrustToken(trust.scanStatus) === "malicious") {
    return true;
  }
  if (SAKHAHUB_BLOCKING_MODERATION_STATES.has(normalizeSakhaHubTrustToken(trust.moderationState))) {
    return true;
  }
  return trust.reasons.some((reason) => {
    const normalized = normalizeSakhaHubTrustToken(reason);
    return normalized === "scan:malicious" || normalized === "static:malicious";
  });
}

function hasMaliciousSakhaHubTrustSignal(trust: SakhaHubPackageSecurityTrust): boolean {
  if (normalizeSakhaHubTrustToken(trust.scanStatus) === "malicious") {
    return true;
  }
  return trust.reasons.some((reason) => {
    const normalized = normalizeSakhaHubTrustToken(reason);
    return normalized === "scan:malicious" || normalized === "static:malicious";
  });
}

function assessSakhaHubTrust(trust: SakhaHubPackageSecurityTrust): SakhaHubTrustAssessment {
  const riskReasons = resolveSakhaHubRiskReasons(trust);
  const notices = resolveSakhaHubTrustStatusNotices(trust);
  if (riskReasons.length === 0 && notices.length === 0) {
    return { disposition: "clean", riskReasons, notices };
  }
  if (isBlockingSakhaHubTrust(trust)) {
    return { disposition: "blocked", riskReasons, notices };
  }
  if (riskReasons.length > 0) {
    return { disposition: "review-required", riskReasons, notices };
  }
  return { disposition: "review-recommended", riskReasons, notices };
}

function buildSakhaHubTrustInstallRecordFields(params: {
  trust: SakhaHubPackageSecurityTrust;
  assessment: SakhaHubTrustAssessment;
  checkedAt: string;
  acknowledgedAt?: string;
}): SakhaHubTrustInstallRecordFields {
  const scanStatus = normalizeSakhaHubTrustToken(params.trust.scanStatus);
  const moderationState = normalizeSakhaHubTrustToken(params.trust.moderationState);
  const reasons = params.trust.reasons
    .map((reason) => normalizeOptionalString(reason))
    .filter((reason): reason is string => Boolean(reason));
  return {
    sakhahubTrustDisposition: params.assessment.disposition,
    ...(scanStatus ? { sakhahubTrustScanStatus: scanStatus } : {}),
    ...(moderationState ? { sakhahubTrustModerationState: moderationState } : {}),
    ...(reasons.length > 0 ? { sakhahubTrustReasons: reasons } : {}),
    ...(params.trust.pending ? { sakhahubTrustPending: true } : {}),
    ...(params.trust.stale ? { sakhahubTrustStale: true } : {}),
    sakhahubTrustCheckedAt: params.checkedAt,
    ...(params.acknowledgedAt ? { sakhahubTrustAcknowledgedAt: params.acknowledgedAt } : {}),
  };
}

function encodeSakhaHubPackagePath(packageName: string): string {
  return packageName
    .split("/")
    .map((part) => encodeURIComponent(part).replaceAll("%40", "@"))
    .join("/");
}

function resolveSakhaHubSubjectUrl(params: {
  baseUrl?: string;
  subject: SakhaHubTrustSubject;
}): string {
  if (params.subject.kind === "skill" && params.subject.ownerHandle) {
    return `${resolveSakhaHubBaseUrl(params.baseUrl)}/${encodeURIComponent(params.subject.ownerHandle)}/skills/${encodeURIComponent(params.subject.packageName)}`;
  }
  const pathRoot = params.subject.kind === "skill" ? "skills" : "plugins";
  return `${resolveSakhaHubBaseUrl(params.baseUrl)}/${pathRoot}/${encodeSakhaHubPackagePath(params.subject.packageName)}`;
}

function resolveSakhaHubSecurityLinks(params: {
  baseUrl?: string;
  subject: SakhaHubTrustSubject;
  version: string;
  links?: {
    subject?: string;
    security?: string;
  };
}): SakhaHubSecurityLinks {
  const subjectUrl = resolveSakhaHubSubjectUrl(params);
  if (params.subject.kind === "skill") {
    const resolvedSubjectUrl = normalizeOptionalString(params.links?.subject) ?? subjectUrl;
    return {
      subject: resolvedSubjectUrl,
      security:
        normalizeOptionalString(params.links?.security) ??
        `${resolvedSubjectUrl}/security-audit?version=${encodeURIComponent(params.version)}`,
    };
  }
  return {
    subject: subjectUrl,
    sakhascan: `${subjectUrl}/security/sakhascan`,
  };
}

function padRight(value: string, width: number): string {
  return `${value}${" ".repeat(Math.max(0, width - visibleWidth(value)))}`;
}

function wrapWords(text: string, width: number): string[] {
  if (visibleWidth(text) <= width) {
    return [text];
  }
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (visibleWidth(next) > width && line) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) {
    lines.push(line);
  }
  return lines;
}

function resolveSakhaHubTrustAccent(
  disposition: SakhaHubTrustAssessment["disposition"],
): (value: string) => string {
  switch (disposition) {
    case "blocked":
      return theme.error;
    case "review-required":
      return theme.warn;
    case "review-recommended":
      return theme.info;
    case "clean":
      return theme.success;
  }
  return theme.info;
}

function formatSakhaHubEvidenceLine(params: {
  label: string;
  value: string;
  accent: (value: string) => string;
}): string {
  const label = sanitizeTerminalText(params.label).replace(/:$/u, "");
  return `${theme.muted(`• ${padRight(label, SAKHAHUB_EVIDENCE_LABEL_WIDTH)}`)} ${params.accent(params.value)}`;
}

function renderSakhaHubTrustBox(
  title: string,
  lines: string[],
  disposition: SakhaHubTrustAssessment["disposition"],
): string {
  const accent = resolveSakhaHubTrustAccent(disposition);
  const columns = Math.max(72, Math.min(process.stdout.columns ?? 88, 104));
  const innerWidth = Math.max(54, Math.min(columns - 4, 78));
  const totalWidth = innerWidth + 4;
  const borderWidth = totalWidth - 2;
  const titleSegment = `─ ${title} `;
  const titleFillWidth = Math.max(0, borderWidth - visibleWidth(titleSegment));
  const top = accent(`╭${titleSegment}${"─".repeat(titleFillWidth)}╮`);
  const bottom = accent(`╰${"─".repeat(borderWidth)}╯`);
  const body = lines.flatMap((line) => {
    if (line === "") {
      return [`${accent("│")} ${" ".repeat(innerWidth)} ${accent("│")}`];
    }
    return wrapWords(line, innerWidth).map(
      (wrapped) => `${accent("│")} ${padRight(wrapped, innerWidth)} ${accent("│")}`,
    );
  });
  return [top, ...body, bottom].join("\n");
}

function formatLinkedSakhaHubValue(params: {
  label: string;
  url: string;
  terminalLinks?: boolean;
}): string {
  const label = sanitizeTerminalText(params.label);
  return formatTerminalLink(label, sanitizeTerminalText(params.url), {
    fallback: label,
    ...(params.terminalLinks !== undefined ? { force: params.terminalLinks } : {}),
  });
}

function formatSakhaHubTrustEvidenceLines(params: {
  trust: SakhaHubPackageSecurityTrust;
  assessment: SakhaHubTrustAssessment;
  links: SakhaHubSecurityLinks;
  terminalLinks?: boolean;
}): string[] {
  const lines: string[] = [];
  const accent = resolveSakhaHubTrustAccent(params.assessment.disposition);
  const securityLink = "sakhascan" in params.links ? params.links.sakhascan : params.links.security;
  const addLine = (label: string, value: string): void => {
    lines.push(formatSakhaHubEvidenceLine({ label, value, accent }));
  };
  const linked = (label: string, url: string): string =>
    formatLinkedSakhaHubValue({ label, url, terminalLinks: params.terminalLinks });
  const scanStatus = normalizeSakhaHubTrustToken(params.trust.scanStatus);
  if (scanStatus) {
    addLine("Security scan:", linked(scanStatus, securityLink));
  }
  const moderationState = normalizeSakhaHubTrustToken(params.trust.moderationState);
  if (moderationState && !SAKHAHUB_SAFE_MODERATION_STATES.has(moderationState)) {
    addLine("Moderation:", sanitizeTerminalText(moderationState));
  }
  for (const reason of params.trust.reasons) {
    const normalized = normalizeSakhaHubTrustToken(reason);
    if (!normalized) {
      continue;
    }
    if (
      params.assessment.disposition === "review-recommended" &&
      isNonRiskReason(params.trust, normalized)
    ) {
      continue;
    }
    switch (normalized) {
      case "scan:malicious":
        addLine("Scanner:", linked("malicious behavior detected", securityLink));
        break;
      case "static:malicious":
        addLine("Scanner:", linked("malicious behavior detected", securityLink));
        break;
      case "payload_strings":
        addLine("Finding:", linked("suspicious payload strings", securityLink));
        break;
      default:
        addLine("Finding:", sanitizeTerminalText(formatSakhaHubReasonCode(reason)));
        break;
    }
  }
  if (params.assessment.disposition === "review-recommended") {
    for (const notice of params.assessment.notices) {
      addLine("Status:", sanitizeTerminalText(notice));
    }
  }
  if (params.trust.blockedFromDownload) {
    addLine("Finding:", "Download disabled by SakhaHub for this release");
  }
  if (lines.length === 0) {
    for (const reason of params.assessment.riskReasons) {
      addLine("Finding:", sanitizeTerminalText(reason));
    }
  }
  return lines;
}

function formatSakhaHubRawLinkLine(label: string, url: string): string {
  return `  ${theme.muted(padRight(label, SAKHAHUB_RAW_LINK_LABEL_WIDTH))} ${theme.info(sanitizeTerminalText(url))}`;
}

function formatSakhaHubRawLinks(params: {
  subject: SakhaHubTrustSubject;
  links: SakhaHubSecurityLinks;
}): string {
  const subjectUrl = sanitizeTerminalText(params.links.subject);
  if ("security" in params.links) {
    return [
      "",
      "Links:",
      formatSakhaHubRawLinkLine("Skill", subjectUrl),
      formatSakhaHubRawLinkLine("Security details", params.links.security),
    ].join("\n");
  }
  return [
    "",
    "Links:",
    formatSakhaHubRawLinkLine("Plugin", subjectUrl),
    formatSakhaHubRawLinkLine("Security scan", params.links.sakhascan),
  ].join("\n");
}

function formatSakhaHubTrustWarning(params: {
  baseUrl?: string;
  subject: SakhaHubTrustSubject;
  version: string;
  trust: SakhaHubPackageSecurityTrust;
  assessment: SakhaHubTrustAssessment;
  mode?: "install" | "update";
  terminalLinks?: boolean;
  links?: {
    subject?: string;
    security?: string;
  };
}): string {
  const links = resolveSakhaHubSecurityLinks({
    baseUrl: params.baseUrl,
    subject: params.subject,
    version: params.version,
    links: params.links,
  });
  const evidenceLines = formatSakhaHubTrustEvidenceLines({
    trust: params.trust,
    assessment: params.assessment,
    links,
    terminalLinks: params.terminalLinks,
  });
  const noun = params.subject.kind;
  if (params.assessment.disposition === "blocked") {
    const malicious = hasMaliciousSakhaHubTrustSignal(params.trust);
    const blockedActionLines =
      params.mode === "update"
        ? malicious
          ? [
              `Latest ${noun} version is marked malicious; Sakha will not download it.`,
              `Uninstall the installed ${noun} unless you have independently reviewed it.`,
            ]
          : [`Latest ${noun} version is blocked by SakhaHub; Sakha will not download it.`]
        : [`Sakha will not install this ${noun} release from SakhaHub.`];
    const blockedTitle = malicious
      ? "BLOCKED - SakhaHub flagged this release as malicious"
      : "BLOCKED - SakhaHub blocked this release";
    return [
      renderSakhaHubTrustBox(
        blockedTitle,
        [
          ...evidenceLines,
          "",
          ...blockedActionLines,
          "Review the SakhaHub security details or contact the package maintainer if you believe this is wrong.",
        ],
        params.assessment.disposition,
      ),
      formatSakhaHubRawLinks({ subject: params.subject, links }),
    ].join("\n");
  }
  if (params.assessment.disposition === "review-required") {
    const riskContext =
      params.subject.kind === "plugin"
        ? "This plugin is not marked malicious, but SakhaHub found security findings or a large local system blast radius."
        : "This skill is not marked malicious, but SakhaHub found security findings or a large instruction/tool-use blast radius.";
    return [
      renderSakhaHubTrustBox(
        "WARNING - SakhaHub found security risks in this release",
        [
          ...evidenceLines,
          "",
          riskContext,
          `Review the SakhaHub security details before ${params.mode === "update" ? "updating" : "installing"}.`,
        ],
        params.assessment.disposition,
      ),
      formatSakhaHubRawLinks({ subject: params.subject, links }),
    ].join("\n");
  }
  return [
    renderSakhaHubTrustBox(
      "REVIEW RECOMMENDED - SakhaHub has not completed a fresh clean check",
      [
        ...evidenceLines,
        "",
        `This does not mean the ${noun} is malicious, but SakhaHub has not completed a clean security check for this release yet.`,
        `Review the SakhaHub security details before ${params.mode === "update" ? "updating" : "installing"}.`,
      ],
      params.assessment.disposition,
    ),
    formatSakhaHubRawLinks({ subject: params.subject, links }),
  ].join("\n");
}

function formatSakhaHubReleaseLabel(packageName: string, version: string): string {
  return `${sanitizeTerminalText(packageName)}@${sanitizeTerminalText(version)}`;
}

function formatSakhaHubSubjectPackageName(subject: SakhaHubTrustSubject): string {
  return subject.kind === "skill" && subject.ownerHandle
    ? `@${subject.ownerHandle}/${subject.packageName}`
    : subject.packageName;
}

function formatSakhaHubSubjectReleaseLabel(subject: SakhaHubTrustSubject, version: string): string {
  return formatSakhaHubReleaseLabel(formatSakhaHubSubjectPackageName(subject), version);
}

function validateSakhaHubSecurityIdentity(params: {
  security: SakhaHubPackageSecurityResponse;
  packageName: string;
  packageLabel?: string;
  version: string;
}): SakhaHubTrustFailure | null {
  const packageLabel = params.packageLabel ?? params.packageName;
  const responsePackageName = normalizeOptionalString(params.security.package?.name);
  if (responsePackageName !== params.packageName) {
    return {
      ok: false,
      error: `SakhaHub release trust check for "${formatSakhaHubReleaseLabel(packageLabel, params.version)}" returned package "${sanitizeTerminalText(responsePackageName ?? "unknown")}".`,
      code: SAKHAHUB_TRUST_ERROR_CODE.SAKHAHUB_SECURITY_UNAVAILABLE,
      version: params.version,
    };
  }
  const responseVersion = normalizeOptionalString(params.security.release?.version);
  if (responseVersion !== params.version) {
    return {
      ok: false,
      error: `SakhaHub release trust check for "${formatSakhaHubReleaseLabel(packageLabel, params.version)}" returned version "${sanitizeTerminalText(responseVersion ?? "unknown")}".`,
      code: SAKHAHUB_TRUST_ERROR_CODE.SAKHAHUB_SECURITY_UNAVAILABLE,
      version: params.version,
    };
  }
  return null;
}

function readSkillVerdictSecurityStatus(
  item: SakhaHubSkillSecurityVerdictItem,
): string | undefined {
  if (!item.security || typeof item.security !== "object") {
    return undefined;
  }
  const security = item.security as { status?: unknown; rawStatus?: unknown };
  if (typeof security.status === "string") {
    return security.status;
  }
  return typeof security.rawStatus === "string" ? security.rawStatus : undefined;
}

function readSkillVerdictSecurityPassed(
  item: SakhaHubSkillSecurityVerdictItem,
): boolean | undefined {
  if (!item.security || typeof item.security !== "object") {
    return undefined;
  }
  const passed = (item.security as { passed?: unknown }).passed;
  return typeof passed === "boolean" ? passed : undefined;
}

function hasUsablePassingSkillVerdictSecurity(item: SakhaHubSkillSecurityVerdictItem): boolean {
  return (
    Boolean(readSkillVerdictSecurityStatus(item)) && readSkillVerdictSecurityPassed(item) === true
  );
}

function hasSkillVerdictSecurityError(item: SakhaHubSkillSecurityVerdictItem): boolean {
  return Boolean(item.error?.code || item.error?.message || item.version === null);
}

function isSkillVerdictPendingReason(reason: string): boolean {
  const normalized = normalizeSakhaHubTrustToken(reason);
  return normalized === "pending" || normalized === "pending_scan" || normalized === "scan_pending";
}

function isSkillVerdictStaleReason(reason: string): boolean {
  const normalized = normalizeSakhaHubTrustToken(reason);
  return normalized === "stale" || normalized === "scan:stale" || normalized === "stale_scan";
}

function isSkillVerdictBlockingReason(reason: string): boolean {
  const normalized = normalizeSakhaHubTrustToken(reason);
  return (
    normalized.includes("malicious") ||
    normalized.includes("malware") ||
    normalized.endsWith("_blocked") ||
    normalized.endsWith(".blocked") ||
    normalized === "blocked"
  );
}

function mapSkillSecurityVerdictToPackageSecurity(params: {
  item: SakhaHubSkillSecurityVerdictItem;
  packageName: string;
  ownerHandle?: string;
  version: string;
}): SakhaHubPackageSecurityResponse {
  const responseSlug = normalizeOptionalString(params.item.slug ?? params.item.requestedSlug);
  if (responseSlug !== params.packageName) {
    throw new Error(
      `SakhaHub skill trust check for "${formatSakhaHubReleaseLabel(params.packageName, params.version)}" returned skill "${sanitizeTerminalText(responseSlug ?? "unknown")}".`,
    );
  }
  const responsePublisher = normalizeOptionalString(params.item.publisherHandle);
  if (params.ownerHandle && responsePublisher !== params.ownerHandle) {
    throw new Error(
      `SakhaHub skill trust check for "${formatSakhaHubReleaseLabel(params.packageName, params.version)}" returned publisher "${sanitizeTerminalText(responsePublisher ?? "unknown")}", expected "${sanitizeTerminalText(params.ownerHandle)}".`,
    );
  }
  const responseVersion = normalizeOptionalString(params.item.version);
  if (responseVersion !== params.version) {
    const reason = params.item.error?.message
      ? `: ${sanitizeTerminalText(params.item.error.message)}`
      : "";
    throw new Error(
      `SakhaHub skill trust check for "${formatSakhaHubReleaseLabel(params.packageName, params.version)}" returned version "${sanitizeTerminalText(responseVersion ?? "unknown")}"${reason}.`,
    );
  }
  if (hasSkillVerdictSecurityError(params.item)) {
    const reason = params.item.error?.message
      ? `: ${sanitizeTerminalText(params.item.error.message)}`
      : "";
    throw new Error(
      `SakhaHub skill trust check for "${formatSakhaHubReleaseLabel(params.packageName, params.version)}" did not return a usable security verdict${reason}.`,
    );
  }
  const decision = normalizeSakhaHubTrustToken(params.item.decision);
  if (params.item.ok && decision === "pass" && !hasUsablePassingSkillVerdictSecurity(params.item)) {
    throw new Error(
      `SakhaHub skill trust check for "${formatSakhaHubReleaseLabel(params.packageName, params.version)}" did not return a usable security verdict.`,
    );
  }

  const securityStatus = normalizeSakhaHubTrustToken(readSkillVerdictSecurityStatus(params.item));
  const securityPassed = readSkillVerdictSecurityPassed(params.item);
  const reasons = params.item.reasons
    .map((reason) => normalizeOptionalString(reason))
    .filter((reason): reason is string => Boolean(reason));
  const securityPassedAllowsInstall = securityPassed ?? true;
  const verdictPassed = params.item.ok && decision === "pass" && securityPassedAllowsInstall;
  const scanStatus = verdictPassed
    ? securityStatus || "clean"
    : securityStatus && securityStatus !== "clean"
      ? securityStatus
      : "suspicious";
  if (!verdictPassed && reasons.length === 0) {
    reasons.push(decision ? `decision:${decision}` : "decision:fail");
  }
  const hasBlockingReason = reasons.some(isSkillVerdictBlockingReason);
  const displayName = normalizeOptionalString(params.item.displayName);
  return {
    package: {
      name: params.packageName,
      family: "skill",
      ...(displayName ? { displayName } : {}),
    },
    release: {
      version: params.version,
    },
    trust: {
      scanStatus,
      moderationState: null,
      blockedFromDownload:
        decision === "blocked" || securityStatus === "malicious" || hasBlockingReason,
      reasons,
      pending: securityStatus === "pending" || reasons.some(isSkillVerdictPendingReason),
      stale: securityStatus === "stale" || reasons.some(isSkillVerdictStaleReason),
    },
  };
}

function resolveSkillSecurityLinks(
  item: SakhaHubSkillSecurityVerdictItem,
): SakhaHubFetchedSubjectSecurity["links"] {
  const subject = normalizeOptionalString(item.skillUrl);
  const security = normalizeOptionalString(item.securityAuditUrl);
  if (!subject && !security) {
    return undefined;
  }
  return {
    ...(subject ? { subject } : {}),
    ...(security ? { security } : {}),
  };
}

function readObject(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function readOptionalStringField(value: unknown, field: string): string | undefined {
  const record = readObject(value);
  return normalizeOptionalString(record?.[field]);
}

function readOptionalNumberField(value: unknown, field: string): number | undefined {
  const record = readObject(value);
  const raw = record?.[field];
  return typeof raw === "number" && Number.isFinite(raw) ? raw : undefined;
}

function mapSkillVerificationSecurityForVerdict(
  verification: SakhaHubSkillVerificationResponse,
  opts?: { allowCleanCardOnlyPass?: boolean },
): unknown {
  const security = readObject(verification.security);
  if (!security || Object.hasOwn(security, "passed")) {
    return verification.security;
  }
  const status =
    normalizeOptionalString(security.status) ?? normalizeOptionalString(security.rawStatus);
  const decisionPass =
    verification.ok && normalizeSakhaHubTrustToken(verification.decision) === "pass";
  if (!status || (!decisionPass && opts?.allowCleanCardOnlyPass !== true)) {
    return verification.security;
  }
  // The owner-qualified fallback uses the older verify endpoint, whose pass
  // decision plus concrete status predates the batched verdict `passed` flag.
  return { ...security, passed: true };
}

function hasOnlyNonSecuritySkillVerifyReasons(reasons: readonly string[]): boolean {
  return (
    reasons.length > 0 &&
    reasons.every((reason) =>
      SAKHAHUB_NON_SECURITY_SKILL_VERIFY_REASONS.has(normalizeSakhaHubTrustToken(reason)),
    )
  );
}

function isOwnerQualifiedSkillNotFoundVerdict(item: SakhaHubSkillSecurityVerdictItem): boolean {
  return item.error?.code === "skill_not_found";
}

function mapSkillVerificationToSecurityVerdictItem(params: {
  verification: SakhaHubSkillVerificationResponse;
  slug: string;
  ownerHandle: string;
  version: string;
}): SakhaHubSkillSecurityVerdictItem {
  const skill = readObject(params.verification.skill);
  const publisher = readObject(params.verification.publisher);
  const versionRecord = readObject(params.verification.version);
  const pageUrl = normalizeOptionalString(params.verification.pageUrl);
  const reasons = params.verification.reasons
    .map((reason) => normalizeOptionalString(reason))
    .filter((reason): reason is string => Boolean(reason));
  const securityStatus = normalizeSakhaHubTrustToken(
    readOptionalStringField(params.verification.security, "status") ??
      readOptionalStringField(params.verification.security, "rawStatus"),
  );
  const cardOnlyCleanFailure =
    !params.verification.ok &&
    securityStatus === "clean" &&
    hasOnlyNonSecuritySkillVerifyReasons(reasons);
  const verifiedVersion =
    normalizeOptionalString(params.verification.version) ??
    readOptionalStringField(versionRecord, "version");
  return {
    ok: cardOnlyCleanFailure ? true : params.verification.ok,
    decision: cardOnlyCleanFailure ? "pass" : params.verification.decision,
    reasons: cardOnlyCleanFailure ? [] : reasons,
    requestedSlug: params.slug,
    requestedVersion: params.version,
    slug:
      normalizeOptionalString(params.verification.slug) ?? readOptionalStringField(skill, "slug"),
    version: verifiedVersion ?? (cardOnlyCleanFailure ? params.version : null),
    displayName:
      normalizeOptionalString(params.verification.displayName) ??
      readOptionalStringField(skill, "displayName"),
    publisherHandle:
      normalizeOptionalString(params.verification.publisherHandle) ??
      readOptionalStringField(publisher, "handle") ??
      params.ownerHandle,
    publisherDisplayName:
      normalizeOptionalString(params.verification.publisherDisplayName) ??
      readOptionalStringField(publisher, "displayName"),
    createdAt:
      params.verification.createdAt ?? readOptionalNumberField(versionRecord, "createdAt") ?? null,
    checkedAt: readOptionalNumberField(params.verification.security, "checkedAt") ?? null,
    ...(pageUrl ? { skillUrl: pageUrl } : {}),
    ...(pageUrl
      ? {
          securityAuditUrl: `${pageUrl}/security-audit?version=${encodeURIComponent(params.version)}`,
        }
      : {}),
    security: mapSkillVerificationSecurityForVerdict(params.verification, {
      allowCleanCardOnlyPass: cardOnlyCleanFailure,
    }),
  };
}

async function fetchOwnerQualifiedSkillSecurityFallback(params: {
  subject: {
    kind: "skill";
    packageName: string;
    ownerHandle?: string;
  };
  version: string;
  baseUrl?: string;
  token?: string;
  timeoutMs?: number;
}): Promise<SakhaHubFetchedSubjectSecurity> {
  const ownerHandle = params.subject.ownerHandle;
  if (!ownerHandle) {
    throw new Error("owner-qualified skill fallback requires ownerHandle");
  }
  const verification = await fetchSakhaHubSkillVerification({
    slug: params.subject.packageName,
    ownerHandle,
    version: params.version,
    baseUrl: params.baseUrl,
    token: params.token,
    timeoutMs: params.timeoutMs,
  });
  const item = mapSkillVerificationToSecurityVerdictItem({
    verification,
    slug: params.subject.packageName,
    ownerHandle,
    version: params.version,
  });
  return {
    security: mapSkillSecurityVerdictToPackageSecurity({
      item,
      packageName: params.subject.packageName,
      ownerHandle,
      version: params.version,
    }),
    links: resolveSkillSecurityLinks(item),
  };
}

async function fetchSakhaHubSubjectSecurity(params: {
  subject: SakhaHubTrustSubject;
  version: string;
  baseUrl?: string;
  token?: string;
  timeoutMs?: number;
}): Promise<SakhaHubFetchedSubjectSecurity> {
  if (params.subject.kind === "plugin") {
    return {
      security: await fetchSakhaHubPackageSecurity({
        name: params.subject.packageName,
        version: params.version,
        baseUrl: params.baseUrl,
        token: params.token,
        timeoutMs: params.timeoutMs,
      }),
    };
  }
  const response = await fetchSakhaHubSkillSecurityVerdicts({
    items: [
      {
        slug: params.subject.packageName,
        ...(params.subject.ownerHandle ? { ownerHandle: params.subject.ownerHandle } : {}),
        version: params.version,
      },
    ],
    baseUrl: params.baseUrl,
    token: params.token,
    timeoutMs: params.timeoutMs,
  });
  if (response.items.length !== 1) {
    throw new Error(
      `SakhaHub skill trust check for "${formatSakhaHubReleaseLabel(params.subject.packageName, params.version)}" returned ${response.items.length} verdicts.`,
    );
  }
  const item = response.items[0];
  if (!item) {
    throw new Error(
      `SakhaHub skill trust check for "${formatSakhaHubReleaseLabel(params.subject.packageName, params.version)}" returned no verdict.`,
    );
  }
  if (params.subject.ownerHandle && isOwnerQualifiedSkillNotFoundVerdict(item)) {
    return await fetchOwnerQualifiedSkillSecurityFallback({
      subject: {
        kind: "skill",
        packageName: params.subject.packageName,
        ownerHandle: params.subject.ownerHandle,
      },
      version: params.version,
      baseUrl: params.baseUrl,
      token: params.token,
      timeoutMs: params.timeoutMs,
    });
  }
  return {
    security: mapSkillSecurityVerdictToPackageSecurity({
      item,
      packageName: params.subject.packageName,
      ...(params.subject.ownerHandle ? { ownerHandle: params.subject.ownerHandle } : {}),
      version: params.version,
    }),
    links: resolveSkillSecurityLinks(item),
  };
}

export async function ensureSakhaHubPackageTrustAcknowledged(params: {
  subject: SakhaHubTrustSubject;
  version: string;
  baseUrl?: string;
  token?: string;
  timeoutMs?: number;
  acknowledgeSakhaHubRisk?: boolean;
  onSakhaHubRisk?: (request: SakhaHubRiskAcknowledgementRequest) => boolean | Promise<boolean>;
  logger?: SakhaHubInstallLogger;
  mode?: "install" | "update";
}): Promise<SakhaHubTrustFailure | SakhaHubTrustAcceptedResult> {
  let trust: SakhaHubPackageSecurityTrust;
  let warningLinks: SakhaHubFetchedSubjectSecurity["links"];
  const packageLabel = formatSakhaHubSubjectPackageName(params.subject);
  const releaseLabel = formatSakhaHubSubjectReleaseLabel(params.subject, params.version);
  try {
    const fetchedSecurity = await fetchSakhaHubSubjectSecurity({
      subject: params.subject,
      version: params.version,
      baseUrl: params.baseUrl,
      token: params.token,
      timeoutMs: params.timeoutMs,
    });
    const identityFailure = validateSakhaHubSecurityIdentity({
      security: fetchedSecurity.security,
      packageName: params.subject.packageName,
      packageLabel,
      version: params.version,
    });
    if (identityFailure) {
      return identityFailure;
    }
    trust = fetchedSecurity.security.trust;
    warningLinks = fetchedSecurity.links;
  } catch (error) {
    return {
      ok: false,
      error: `SakhaHub release trust check failed for "${releaseLabel}": ${sanitizeTerminalText(formatErrorMessage(error))}`,
      code: SAKHAHUB_TRUST_ERROR_CODE.SAKHAHUB_SECURITY_UNAVAILABLE,
      version: params.version,
    };
  }

  const assessment = assessSakhaHubTrust(trust);
  const checkedAt = new Date().toISOString();
  const acceptTrust = (opts?: {
    acknowledgedAt?: string;
    warning?: string;
  }): SakhaHubTrustAcceptedResult => ({
    ok: true,
    trustInstallRecordFields: buildSakhaHubTrustInstallRecordFields({
      trust,
      assessment,
      checkedAt,
      ...(opts?.acknowledgedAt ? { acknowledgedAt: opts.acknowledgedAt } : {}),
    }),
    ...(opts?.warning ? { warning: opts.warning } : {}),
  });
  if (assessment.disposition === "clean") {
    return acceptTrust();
  }

  const terminalWarning = formatSakhaHubTrustWarning({
    baseUrl: params.baseUrl,
    subject: params.subject,
    version: params.version,
    trust,
    assessment,
    mode: params.mode,
    terminalLinks: params.logger?.terminalLinks,
    links: warningLinks,
  });
  const warning = stripAnsi(
    formatSakhaHubTrustWarning({
      baseUrl: params.baseUrl,
      subject: params.subject,
      version: params.version,
      trust,
      assessment,
      mode: params.mode,
      terminalLinks: false,
      links: warningLinks,
    }),
  );
  params.logger?.warn?.(terminalWarning);
  if (assessment.disposition === "review-recommended") {
    return acceptTrust({ warning });
  }
  if (assessment.disposition === "blocked") {
    const blockedVerb = params.mode === "update" ? "update" : "install";
    return {
      ok: false,
      error: `SakhaHub blocked this release; ${blockedVerb} was not started.`,
      code: SAKHAHUB_TRUST_ERROR_CODE.SAKHAHUB_DOWNLOAD_BLOCKED,
      warning,
      version: params.version,
    };
  }
  if (params.acknowledgeSakhaHubRisk) {
    return acceptTrust({ acknowledgedAt: new Date().toISOString(), warning });
  }

  const acknowledged = params.onSakhaHubRisk
    ? await params.onSakhaHubRisk({
        packageName: packageLabel,
        version: params.version,
        trust,
        acknowledgementKind:
          assessment.disposition === "review-required" ? "type-package" : "confirm",
        warning,
      })
    : false;
  if (acknowledged) {
    return acceptTrust({ acknowledgedAt: new Date().toISOString(), warning });
  }
  return {
    ok: false,
    error: `${params.mode === "update" ? "Update" : "Install"} cancelled; rerun with --acknowledge-sakhahub-risk to continue after reviewing the warning.`,
    code: SAKHAHUB_TRUST_ERROR_CODE.SAKHAHUB_RISK_ACKNOWLEDGEMENT_REQUIRED,
    warning,
    version: params.version,
  };
}
