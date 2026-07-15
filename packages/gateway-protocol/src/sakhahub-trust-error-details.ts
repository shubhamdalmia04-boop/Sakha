/** Structured SakhaHub trust details carried in gateway error payloads. */
export const SakhaHubTrustErrorCodes = {
  SECURITY_UNAVAILABLE: "sakhahub_security_unavailable",
  RISK_ACKNOWLEDGEMENT_REQUIRED: "sakhahub_risk_acknowledgement_required",
  DOWNLOAD_BLOCKED: "sakhahub_download_blocked",
} as const;

export type SakhaHubTrustErrorCode =
  (typeof SakhaHubTrustErrorCodes)[keyof typeof SakhaHubTrustErrorCodes];

export type SakhaHubTrustErrorDetails = {
  sakhahubTrustCode?: SakhaHubTrustErrorCode;
  version?: string;
  warning?: string;
};

function normalizeNonEmptyString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0 ? value : undefined;
}

export function isSakhaHubTrustErrorCode(value: unknown): value is SakhaHubTrustErrorCode {
  return (
    value === SakhaHubTrustErrorCodes.SECURITY_UNAVAILABLE ||
    value === SakhaHubTrustErrorCodes.RISK_ACKNOWLEDGEMENT_REQUIRED ||
    value === SakhaHubTrustErrorCodes.DOWNLOAD_BLOCKED
  );
}

export function buildSakhaHubTrustErrorDetails(params: {
  code?: SakhaHubTrustErrorCode;
  version?: string;
  warning?: string;
}): SakhaHubTrustErrorDetails | undefined {
  if (!params.code && !params.version && !params.warning) {
    return undefined;
  }
  return {
    ...(params.code ? { sakhahubTrustCode: params.code } : {}),
    ...(params.version ? { version: params.version } : {}),
    ...(params.warning ? { warning: params.warning } : {}),
  };
}

export function readSakhaHubTrustErrorDetails(
  details: unknown,
): SakhaHubTrustErrorDetails | undefined {
  if (!details || typeof details !== "object" || Array.isArray(details)) {
    return undefined;
  }
  const raw = details as {
    sakhahubTrustCode?: unknown;
    version?: unknown;
    warning?: unknown;
  };
  const code = isSakhaHubTrustErrorCode(raw.sakhahubTrustCode) ? raw.sakhahubTrustCode : undefined;
  const version = normalizeNonEmptyString(raw.version);
  const warning = normalizeNonEmptyString(raw.warning);
  if (!code && !version && !warning) {
    return undefined;
  }
  return {
    ...(code ? { sakhahubTrustCode: code } : {}),
    ...(version ? { version } : {}),
    ...(warning ? { warning } : {}),
  };
}
