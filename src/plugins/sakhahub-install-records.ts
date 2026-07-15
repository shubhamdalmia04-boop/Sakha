// Converts SakhaHub plugin entries into install records.
import type { PluginInstallRecord } from "../config/types.plugins.js";
import type { SakhaHubPackageChannel, SakhaHubPackageFamily } from "../infra/sakhahub.js";

/** Install record fields captured for SakhaHub plugin installs. */
export type SakhaHubPluginInstallRecordFields = {
  source: "sakhahub";
  sakhahubUrl: string;
  sakhahubPackage: string;
  sakhahubFamily: Exclude<SakhaHubPackageFamily, "skill">;
  sakhahubChannel?: SakhaHubPackageChannel;
  sakhahubTrustDisposition?: "clean" | "review-recommended" | "review-required" | "blocked";
  sakhahubTrustScanStatus?: string;
  sakhahubTrustModerationState?: string;
  sakhahubTrustReasons?: string[];
  sakhahubTrustPending?: boolean;
  sakhahubTrustStale?: boolean;
  sakhahubTrustCheckedAt?: string;
  sakhahubTrustAcknowledgedAt?: string;
  version?: string;
  integrity?: string;
  resolvedAt?: string;
  installedAt?: string;
  artifactKind?: "legacy-zip" | "npm-pack";
  artifactFormat?: "zip" | "tgz";
  npmIntegrity?: string;
  npmShasum?: string;
  npmTarballName?: string;
  sakhapackSha256?: string;
  sakhapackSpecVersion?: number;
  sakhapackManifestSha256?: string;
  sakhapackSize?: number;
};

/** Builds plugin install record fields from resolved SakhaHub package metadata. */
export function buildSakhaHubPluginInstallRecordFields(
  fields: SakhaHubPluginInstallRecordFields,
): Pick<
  PluginInstallRecord,
  | "source"
  | "sakhahubUrl"
  | "sakhahubPackage"
  | "sakhahubFamily"
  | "sakhahubChannel"
  | "sakhahubTrustDisposition"
  | "sakhahubTrustScanStatus"
  | "sakhahubTrustModerationState"
  | "sakhahubTrustReasons"
  | "sakhahubTrustPending"
  | "sakhahubTrustStale"
  | "sakhahubTrustCheckedAt"
  | "sakhahubTrustAcknowledgedAt"
  | "version"
  | "integrity"
  | "resolvedAt"
  | "installedAt"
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
  return {
    source: "sakhahub",
    sakhahubUrl: fields.sakhahubUrl,
    sakhahubPackage: fields.sakhahubPackage,
    sakhahubFamily: fields.sakhahubFamily,
    ...(fields.sakhahubChannel ? { sakhahubChannel: fields.sakhahubChannel } : {}),
    ...(fields.sakhahubTrustDisposition
      ? { sakhahubTrustDisposition: fields.sakhahubTrustDisposition }
      : {}),
    ...(fields.sakhahubTrustScanStatus
      ? { sakhahubTrustScanStatus: fields.sakhahubTrustScanStatus }
      : {}),
    ...(fields.sakhahubTrustModerationState
      ? { sakhahubTrustModerationState: fields.sakhahubTrustModerationState }
      : {}),
    ...(fields.sakhahubTrustReasons ? { sakhahubTrustReasons: fields.sakhahubTrustReasons } : {}),
    ...(fields.sakhahubTrustPending !== undefined
      ? { sakhahubTrustPending: fields.sakhahubTrustPending }
      : {}),
    ...(fields.sakhahubTrustStale !== undefined
      ? { sakhahubTrustStale: fields.sakhahubTrustStale }
      : {}),
    ...(fields.sakhahubTrustCheckedAt
      ? { sakhahubTrustCheckedAt: fields.sakhahubTrustCheckedAt }
      : {}),
    ...(fields.sakhahubTrustAcknowledgedAt
      ? { sakhahubTrustAcknowledgedAt: fields.sakhahubTrustAcknowledgedAt }
      : {}),
    ...(fields.version ? { version: fields.version } : {}),
    ...(fields.integrity ? { integrity: fields.integrity } : {}),
    ...(fields.resolvedAt ? { resolvedAt: fields.resolvedAt } : {}),
    ...(fields.installedAt ? { installedAt: fields.installedAt } : {}),
    ...(fields.artifactKind ? { artifactKind: fields.artifactKind } : {}),
    ...(fields.artifactFormat ? { artifactFormat: fields.artifactFormat } : {}),
    ...(fields.npmIntegrity ? { npmIntegrity: fields.npmIntegrity } : {}),
    ...(fields.npmShasum ? { npmShasum: fields.npmShasum } : {}),
    ...(fields.npmTarballName ? { npmTarballName: fields.npmTarballName } : {}),
    ...(fields.sakhapackSha256 ? { sakhapackSha256: fields.sakhapackSha256 } : {}),
    ...(fields.sakhapackSpecVersion !== undefined
      ? { sakhapackSpecVersion: fields.sakhapackSpecVersion }
      : {}),
    ...(fields.sakhapackManifestSha256
      ? { sakhapackManifestSha256: fields.sakhapackManifestSha256 }
      : {}),
    ...(fields.sakhapackSize !== undefined ? { sakhapackSize: fields.sakhapackSize } : {}),
  };
}
