// Parses explicit SakhaHub package install specs.
import { normalizeLowercaseStringOrEmpty } from "@sakha/normalization-core/string-coerce";

/** Parses explicit `sakhahub:<name>[@version]` package specs for SakhaHub installs. */
export function parseSakhaHubPluginSpec(raw: string): {
  name: string;
  version?: string;
  baseUrl?: string;
} | null {
  const trimmed = raw.trim();
  if (!normalizeLowercaseStringOrEmpty(trimmed).startsWith("sakhahub:")) {
    return null;
  }
  const spec = trimmed.slice("sakhahub:".length).trim();
  if (!spec) {
    return null;
  }
  const atIndex = spec.lastIndexOf("@");
  if (atIndex <= 0) {
    return { name: spec };
  }
  if (atIndex >= spec.length - 1) {
    return null;
  }
  const name = spec.slice(0, atIndex).trim();
  const version = spec.slice(atIndex + 1).trim();
  if (!name || !version) {
    return null;
  }
  return {
    name,
    version,
  };
}
