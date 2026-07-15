// Gateway model-pricing config helper.
// Resolves whether cost/pricing metadata should be available to Gateway surfaces.
import type { SakhaConfig } from "../config/types.sakha.js";

/** Returns whether gateway model pricing/cost metadata should be shown. */
export function isGatewayModelPricingEnabled(config: SakhaConfig): boolean {
  return config.models?.pricing?.enabled !== false;
}
