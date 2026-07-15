// Defaults for agent metadata when upstream does not supply them.
// Hardened fork: local-only brain, no cloud model default or fallback (see jarvis-spec.md principle #2).
export const DEFAULT_PROVIDER = "ollama";
// qwen2.5:3b, not 7b: on this CPU-only Intel Mac (no GPU offload), 7b takes
// ~80s for a one-sentence reply versus ~7s for 3b (measured) - voice/dictation
// interaction needs the faster model to stay usable.
export const DEFAULT_MODEL = "qwen2.5:3b";
// Conservative fallback used when model metadata is unavailable.
export const DEFAULT_CONTEXT_TOKENS = 200_000;
