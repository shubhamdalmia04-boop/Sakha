// Mistral provider module implements model/runtime integration.
import { buildManifestModelProviderConfig } from "sakha/plugin-sdk/provider-catalog-shared";
import type { ModelProviderConfig } from "sakha/plugin-sdk/provider-model-shared";
import manifest from "./sakha.plugin.json" with { type: "json" };

export function buildMistralProvider(): ModelProviderConfig {
  return buildManifestModelProviderConfig({
    providerId: "mistral",
    catalog: manifest.modelCatalog.providers.mistral,
  });
}
