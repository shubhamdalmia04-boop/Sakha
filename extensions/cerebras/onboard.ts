/**
 * Cerebras onboarding config helpers.
 */
import {
  createModelCatalogPresetAppliers,
  type SakhaConfig,
} from "sakha/plugin-sdk/provider-onboard";
import {
  buildCerebrasModelDefinition,
  CEREBRAS_BASE_URL,
  CEREBRAS_MODEL_CATALOG,
} from "./models.js";

/** Default Cerebras model reference used after onboarding. */
export const CEREBRAS_DEFAULT_MODEL_REF = "cerebras/zai-glm-4.7";

const cerebrasPresetAppliers = createModelCatalogPresetAppliers({
  primaryModelRef: CEREBRAS_DEFAULT_MODEL_REF,
  resolveParams: (_cfg: SakhaConfig) => ({
    providerId: "cerebras",
    api: "openai-completions",
    baseUrl: CEREBRAS_BASE_URL,
    catalogModels: CEREBRAS_MODEL_CATALOG.map(buildCerebrasModelDefinition),
    aliases: [{ modelRef: CEREBRAS_DEFAULT_MODEL_REF, alias: "Cerebras GLM 4.7" }],
  }),
});

/** Applies Cerebras provider/catalog config and default model aliases. */
export function applyCerebrasConfig(cfg: SakhaConfig): SakhaConfig {
  return cerebrasPresetAppliers.applyConfig(cfg);
}
