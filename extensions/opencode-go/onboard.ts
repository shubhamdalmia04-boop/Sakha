// Opencode Go setup module handles plugin onboarding behavior.
import { applyAgentDefaultModelPrimary, type SakhaConfig } from "sakha/plugin-sdk/provider-onboard";

export const OPENCODE_GO_DEFAULT_MODEL_REF = "opencode-go/kimi-k2.6";

export function applyOpencodeGoProviderConfig(cfg: SakhaConfig): SakhaConfig {
  return cfg;
}

export function applyOpencodeGoConfig(cfg: SakhaConfig): SakhaConfig {
  return applyAgentDefaultModelPrimary(
    applyOpencodeGoProviderConfig(cfg),
    OPENCODE_GO_DEFAULT_MODEL_REF,
  );
}
