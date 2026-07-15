// Defines official external install records for plugins.
import type { PluginInstallRecord } from "../config/types.plugins.js";
import { parseRegistryNpmSpec } from "../infra/npm-registry-spec.js";
import { parseSakhaHubPluginSpec } from "../infra/sakhahub-spec.js";
import {
  getOfficialExternalPluginCatalogEntry,
  resolveOfficialExternalPluginInstall,
  type OfficialExternalPluginCatalogEntry,
} from "./official-external-plugin-catalog.js";

function resolveNpmSpecPackageName(spec: string | undefined): string | undefined {
  return spec ? parseRegistryNpmSpec(spec)?.name : undefined;
}

function resolveSakhaHubSpecPackageName(spec: string | undefined): string | undefined {
  return spec ? parseSakhaHubPluginSpec(spec)?.name : undefined;
}

function resolveOfficialPackageNames(params: {
  entry: OfficialExternalPluginCatalogEntry;
  npmSpec?: string;
  sakhahubSpec?: string;
}): string[] {
  return [
    resolveSakhaHubSpecPackageName(params.sakhahubSpec),
    resolveNpmSpecPackageName(params.npmSpec),
    params.entry.name,
  ].filter((value): value is string => Boolean(value));
}

function resolveRecordedSakhaHubPackageNames(record: PluginInstallRecord): string[] {
  return [record.sakhahubPackage, resolveSakhaHubSpecPackageName(record.spec)].filter(
    (value): value is string => Boolean(value),
  );
}

function isOfficialSakhaHubInstallRecord(record: PluginInstallRecord): boolean {
  if (record.source !== "sakhahub" || record.sakhahubChannel !== "official") {
    return false;
  }
  return (record.sakhahubUrl ?? "").replace(/\/+$/, "") === "https://sakhahub.ai";
}

/** Resolves the official npm spec when an install record matches the trusted catalog package. */
export function resolveTrustedSourceLinkedOfficialNpmSpec(params: {
  pluginId: string;
  record: PluginInstallRecord;
}): string | undefined {
  if (params.record.source !== "npm") {
    return undefined;
  }
  const entry = getOfficialExternalPluginCatalogEntry(params.pluginId);
  if (!entry) {
    return undefined;
  }
  const officialSpec = resolveOfficialExternalPluginInstall(entry)?.npmSpec;
  const officialPackageName = resolveNpmSpecPackageName(officialSpec);
  if (!officialSpec || !officialPackageName) {
    return undefined;
  }
  const recordedPackageNames = [
    params.record.resolvedName,
    resolveNpmSpecPackageName(params.record.spec),
    resolveNpmSpecPackageName(params.record.resolvedSpec),
  ].filter((value): value is string => Boolean(value));
  return recordedPackageNames.includes(officialPackageName) ? officialSpec : undefined;
}

/** Resolves the official SakhaHub spec when a trusted-source install record matches. */
export function resolveTrustedSourceLinkedOfficialSakhaHubSpec(params: {
  pluginId: string;
  record: PluginInstallRecord;
}): string | undefined {
  return resolveTrustedSourceLinkedOfficialSakhaHubInstall(params)?.sakhahubSpec;
}

/** Resolves official SakhaHub/npm specs linked to a trusted-source install record. */
export function resolveTrustedSourceLinkedOfficialSakhaHubInstall(params: {
  pluginId: string;
  record: PluginInstallRecord;
}): { sakhahubSpec?: string; npmSpec?: string } | undefined {
  if (params.record.source !== "sakhahub") {
    return undefined;
  }
  const entry = getOfficialExternalPluginCatalogEntry(params.pluginId);
  if (!entry) {
    return undefined;
  }
  const install = resolveOfficialExternalPluginInstall(entry);
  const officialSakhaHubSpec = install?.sakhahubSpec;
  const officialNpmSpec = install?.npmSpec;
  const officialNames = resolveOfficialPackageNames({
    entry,
    npmSpec: officialNpmSpec,
    sakhahubSpec: officialSakhaHubSpec,
  });
  if (officialNames.length === 0) {
    return undefined;
  }
  const recordedPackageNames = resolveRecordedSakhaHubPackageNames(params.record);
  const matchesOfficialPackage = recordedPackageNames.some((name) => officialNames.includes(name));
  if (!matchesOfficialPackage) {
    return undefined;
  }
  if (officialSakhaHubSpec || isOfficialSakhaHubInstallRecord(params.record)) {
    return {
      ...(officialSakhaHubSpec ? { sakhahubSpec: officialSakhaHubSpec } : {}),
      ...(officialNpmSpec ? { npmSpec: officialNpmSpec } : {}),
    };
  }
  return undefined;
}
