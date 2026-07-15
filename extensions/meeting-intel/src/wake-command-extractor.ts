// Direct TS port of the Android app's VoiceWakeCommandExtractor.extractCommand (see
// apps/android/app/src/main/java/ai/sakha/app/voice/VoiceWakeCommandExtractor.kt) - kept
// behavior-identical (case-insensitive phrase match, everything after it is the command, leading
// punctuation/whitespace trimmed) so the same wake phrase works the same way whether it's caught
// by Android's own SpeechRecognizer (outer "start listening"/"stop listening") or, as here, by
// scanning the realtime transcript segments already flowing through a whisper session server-side
// (inner "Sakha, ..." mid-session commands).
const PUNCTUATION_RE = /^[\s!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~]+/;

export function extractWakeCommand(text: string, triggerWords: string[]): string | undefined {
  const raw = text.trim();
  if (!raw) {
    return undefined;
  }

  const triggers = [...new Set(triggerWords.map((w) => w.trim().toLowerCase()).filter(Boolean))];
  if (triggers.length === 0) {
    return undefined;
  }

  const alternation = triggers.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
  // \b is ASCII-word-only in JS regex, so it silently fails to bound non-Latin trigger words
  // (observed live: Devanagari/Urdu transliterations of "Sakha"); this lookahead checks for
  // whitespace/punctuation/end-of-string instead, which works for any script.
  const regex = new RegExp(
    `(?:^|\\s)(${alternation})(?=[\\s\\p{P}]|$)[\\s\\p{P}]*([\\s\\S]+)$`,
    "iu",
  );
  const match = regex.exec(raw);
  const extracted = match?.[2]?.trim();
  if (!extracted) {
    return undefined;
  }

  const cleaned = extracted.replace(PUNCTUATION_RE, "").trim();
  return cleaned || undefined;
}
