// Telegram API module exposes the plugin public contract.
import type { SakhaConfig } from "./runtime-api.js";
import { inspectTelegramAccount } from "./src/account-inspect.js";

export function inspectTelegramReadOnlyAccount(cfg: SakhaConfig, accountId?: string | null) {
  return inspectTelegramAccount({ cfg, accountId });
}
