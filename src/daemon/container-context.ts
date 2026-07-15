/** Detects whether a daemon was launched by Sakha's container-aware service wrapper. */
import { normalizeOptionalString } from "@sakha/normalization-core/string-coerce";

/** Resolves the daemon container hint exposed by managed service environments. */
export function resolveDaemonContainerContext(
  env: Record<string, string | undefined> = process.env,
): string | null {
  return (
    normalizeOptionalString(env.SAKHA_CONTAINER_HINT) ||
    normalizeOptionalString(env.SAKHA_CONTAINER) ||
    null
  );
}
