// Plugin uninstall id resolver for registry ids, display names, npm specs, and SakhaHub specs.
import type { SakhaConfig } from "../config/types.sakha.js";
import { parseSakhaHubPluginSpec } from "../infra/sakhahub-spec.js";
import type { PluginRecord } from "../plugins/registry.js";

/** Resolve user input to the plugin id that should be removed from config/install records. */
export function resolvePluginUninstallId<
  TPlugin extends Pick<PluginRecord, "id" | "name">,
>(params: {
  rawId: string;
  config: SakhaConfig;
  plugins: TPlugin[];
}): { pluginId: string; plugin?: TPlugin } {
  const rawId = params.rawId.trim();
  const plugin = params.plugins.find((entry) => entry.id === rawId || entry.name === rawId);
  if (plugin) {
    return { pluginId: plugin.id, plugin };
  }

  for (const [pluginId, install] of Object.entries(params.config.plugins?.installs ?? {})) {
    if (
      install.spec === rawId ||
      install.resolvedSpec === rawId ||
      install.resolvedName === rawId ||
      install.marketplacePlugin === rawId
    ) {
      return { pluginId };
    }
  }

  const requestedSakhaHub = parseSakhaHubPluginSpec(rawId);
  if (requestedSakhaHub) {
    for (const [pluginId, install] of Object.entries(params.config.plugins?.installs ?? {})) {
      const installedSakhaHubName =
        install.sakhahubPackage ??
        parseSakhaHubPluginSpec(install.spec ?? "")?.name ??
        parseSakhaHubPluginSpec(install.resolvedSpec ?? "")?.name;
      if (installedSakhaHubName === requestedSakhaHub.name) {
        return { pluginId };
      }
    }
  }

  return { pluginId: rawId };
}
