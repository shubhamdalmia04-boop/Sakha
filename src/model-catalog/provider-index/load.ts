// Provider-index loader normalizes bundled installable-provider metadata and falls back to an empty index.
import { normalizeSakhaProviderIndex } from "./normalize.js";
import { SAKHA_PROVIDER_INDEX } from "./sakha-provider-index.js";
import type { SakhaProviderIndex } from "./types.js";

// Load the bundled provider index through the normalizer. Invalid generated or
// caller-supplied data falls back to an empty v1 index instead of leaking shape.
export function loadSakhaProviderIndex(source: unknown = SAKHA_PROVIDER_INDEX): SakhaProviderIndex {
  return normalizeSakhaProviderIndex(source) ?? { version: 1, providers: {} };
}
