/**
 * Conservative defaults for self-hosted providers when the model catalog
 * cannot supply pricing or token limits.
 */
/** Default context window used for self-hosted provider catalog entries. */
export const SELF_HOSTED_DEFAULT_CONTEXT_WINDOW = 128000;
/** Default output-token cap used for self-hosted provider catalog entries. */
export const SELF_HOSTED_DEFAULT_MAX_TOKENS = 8192;
/** Zero-cost pricing used for self-hosted provider catalog entries. */
export const SELF_HOSTED_DEFAULT_COST = {
  input: 0,
  output: 0,
  cacheRead: 0,
  cacheWrite: 0,
};

// Without an explicit timeoutSeconds, provider requests fall back to the generic ~120s idle/stream
// watchdog (see models.providers.*.timeoutSeconds help text) - fine for fast cloud APIs, but
// self-hosted providers can run on CPU-only or loaded hardware where prompt-eval for a real
// tool-heavy system prompt routinely exceeds that before the first token even streams back,
// tripping the watchdog on ordinary turns, not just slow ones. Mirrors the ollama/lmstudio
// plugins' own tuned value for the same failure mode.
export const SELF_HOSTED_DEFAULT_TIMEOUT_SECONDS = 550;
