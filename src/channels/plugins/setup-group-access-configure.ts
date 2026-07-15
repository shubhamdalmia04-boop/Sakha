/**
 * Channel setup group access configurator.
 *
 * Applies prompted group policy and allowlist entries through channel-specific hooks.
 */
import type { SakhaConfig } from "../../config/types.sakha.js";
import type { WizardPrompter } from "../../wizard/prompts.js";
import { promptChannelAccessConfig, type ChannelAccessPolicy } from "./setup-group-access.js";

/**
 * Applies prompted group access config through channel-specific policy/allowlist hooks.
 */
export async function configureChannelAccessWithAllowlist<TResolved>(params: {
  cfg: SakhaConfig;
  prompter: WizardPrompter;
  label: string;
  currentPolicy: ChannelAccessPolicy;
  currentEntries: string[];
  placeholder: string;
  updatePrompt: boolean;
  skipAllowlistEntries?: boolean;
  setPolicy: (cfg: SakhaConfig, policy: ChannelAccessPolicy) => SakhaConfig;
  resolveAllowlist?: (params: { cfg: SakhaConfig; entries: string[] }) => Promise<TResolved>;
  applyAllowlist?: (params: { cfg: SakhaConfig; resolved: TResolved }) => SakhaConfig;
}): Promise<SakhaConfig> {
  let next = params.cfg;
  const accessConfig = await promptChannelAccessConfig({
    prompter: params.prompter,
    label: params.label,
    currentPolicy: params.currentPolicy,
    currentEntries: params.currentEntries,
    placeholder: params.placeholder,
    updatePrompt: params.updatePrompt,
    skipAllowlistEntries: params.skipAllowlistEntries,
  });
  if (!accessConfig) {
    return next;
  }
  if (accessConfig.policy !== "allowlist") {
    // Non-allowlist policies intentionally bypass resolver hooks so stale
    // allowlist entries are not re-applied after choosing open/disabled.
    return params.setPolicy(next, accessConfig.policy);
  }
  if (params.skipAllowlistEntries || !params.resolveAllowlist || !params.applyAllowlist) {
    return params.setPolicy(next, "allowlist");
  }
  const resolved = await params.resolveAllowlist({
    cfg: next,
    entries: accessConfig.entries,
  });
  next = params.setPolicy(next, "allowlist");
  return params.applyAllowlist({
    cfg: next,
    resolved,
  });
}
