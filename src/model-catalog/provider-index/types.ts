// Provider-index types describe install hints, auth choices, and preview catalogs for discoverable providers.
import type { ModelCatalogProvider } from "@sakha/model-catalog-core/model-catalog-types";

// Normalized provider-index schema. It describes providers discoverable before
// plugin install, including install hints, auth choices, and preview catalogs.
export type SakhaProviderIndexPluginInstall = {
  sakhahubSpec?: string;
  npmSpec?: string;
  defaultChoice?: "sakhahub" | "npm";
  minHostVersion?: string;
  expectedIntegrity?: string;
};

export type SakhaProviderIndexPlugin = {
  id: string;
  package?: string;
  source?: string;
  install?: SakhaProviderIndexPluginInstall;
};

export type SakhaProviderIndexProviderAuthChoice = {
  method: string;
  choiceId: string;
  choiceLabel: string;
  choiceHint?: string;
  assistantPriority?: number;
  assistantVisibility?: "visible" | "manual-only";
  groupId?: string;
  groupLabel?: string;
  groupHint?: string;
  optionKey?: string;
  cliFlag?: string;
  cliOption?: string;
  cliDescription?: string;
  onboardingScopes?: readonly ("text-inference" | "image-generation" | "music-generation")[];
};

export type SakhaProviderIndexProvider = {
  id: string;
  name: string;
  plugin: SakhaProviderIndexPlugin;
  docs?: string;
  categories?: readonly string[];
  authChoices?: readonly SakhaProviderIndexProviderAuthChoice[];
  previewCatalog?: ModelCatalogProvider;
};

export type SakhaProviderIndex = {
  version: number;
  providers: Readonly<Record<string, SakhaProviderIndexProvider>>;
};
