// Identifies Sakha-authored assistant rows that are transcript bookkeeping,
// not provider model output. Some history surfaces keep gateway-injected rows
// visible, so use the narrower delivery-mirror predicate when visibility matters.
const TRANSCRIPT_ONLY_SAKHA_ASSISTANT_MODELS = new Set<string>([
  "delivery-mirror",
  "gateway-injected",
]);

export function isTranscriptOnlySakhaAssistantModel(provider: unknown, model: unknown): boolean {
  return (
    provider === "sakha" &&
    typeof model === "string" &&
    TRANSCRIPT_ONLY_SAKHA_ASSISTANT_MODELS.has(model)
  );
}

export function isTranscriptOnlySakhaAssistantMessage(message: unknown): boolean {
  if (!message || typeof message !== "object" || Array.isArray(message)) {
    return false;
  }
  const entry = message as { role?: unknown; provider?: unknown; model?: unknown };
  return (
    entry.role === "assistant" && isTranscriptOnlySakhaAssistantModel(entry.provider, entry.model)
  );
}

export function isSakhaDeliveryMirrorAssistantMessage(message: unknown): boolean {
  if (!message || typeof message !== "object" || Array.isArray(message)) {
    return false;
  }
  const entry = message as { role?: unknown; provider?: unknown; model?: unknown };
  return (
    entry.role === "assistant" && entry.provider === "sakha" && entry.model === "delivery-mirror"
  );
}
