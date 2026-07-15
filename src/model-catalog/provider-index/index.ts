// Provider-index public facade for normalized provider discovery metadata.
export { loadSakhaProviderIndex } from "./load.js";
export { normalizeSakhaProviderIndex } from "./normalize.js";
export type {
  SakhaProviderIndex,
  SakhaProviderIndexPluginInstall,
  SakhaProviderIndexPlugin,
  SakhaProviderIndexProviderAuthChoice,
  SakhaProviderIndexProvider,
} from "./types.js";
