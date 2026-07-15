// Real-time meeting-whisper gateway sessions: mirrors translation-session.ts's exact shape
// (in-memory session map, OpenAI realtime transcription, client<->gateway session RPCs the
// Android app opens itself, not agent-tool-driven), but the per-segment reaction differs:
//
// 1. If the segment contains the "Sakha" wake phrase (extractWakeCommand), the text after it is
//    routed to a real, isolated `main` agent turn (full tool access, same identity/model as the
//    owner's normal assistant) and the reply is pushed back to speak through the earpiece - this
//    is what makes "Sakha, <anything>" during a live conversation behave like a normal request.
// 2. Otherwise, the segment is fuzzy-matched against known discussion-record person names
//    (listKnownPersonNames); a match not already surfaced this session triggers a proactive
//    spoken reminder of the most recent past discussion with that person.
//
// On close, exactly like translation-session.ts: summarize the accumulated transcript through
// the isolated "meeting-summarizer" agent (local Ollama, zero tools) and write a
// discussion_records row, so the conversation itself becomes future context.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { resolveAgentWorkspaceDir } from "sakha/plugin-sdk/health";
import type { SakhaPluginApi } from "sakha/plugin-sdk/plugin-entry";
import { resolveProviderAuthProfileApiKey } from "sakha/plugin-sdk/provider-auth";
import {
  getRealtimeTranscriptionProvider,
  type RealtimeTranscriptionSession,
} from "sakha/plugin-sdk/realtime-transcription";
import { fetchWithSsrFGuard } from "sakha/plugin-sdk/ssrf-runtime";
import { resolveStateDir } from "sakha/plugin-sdk/state-paths";
import {
  createDiscussionRecord,
  listKnownPersonNames,
  queryDiscussionRecords,
  type DiscussionRecord,
} from "./discussion-db.js";
import { isMeetingTranslationEnabled } from "./translation-consent-db.js";
import { extractWakeCommand } from "./wake-command-extractor.js";

export const SUMMARIZER_AGENT_ID = "meeting-summarizer";
// "plugin."-prefixed so the gateway's broadcast scope guard (src/gateway/server-broadcast.ts:
// hasEventScope) auto-allows it for operator connections. A bare "meeting-intel.whisper.event"
// name has no entry in that guard's static allowlist and no plugin.* prefix, so every broadcast
// was being silently dropped for every client - confirmed live: the server-side session ran
// correctly (transcription, translation, wake-command detection all worked), but zero push events
// ever reached the phone, including the "stop" event this session's close depends on.
const WHISPER_EVENT = "plugin.meeting-intel.whisper.event";
// Always included alongside whatever the client sends: observed live, OpenAI's realtime
// transcription model renders the invented word "Sakha" in Urdu or Devanagari script on some
// utterances with no language hint, using several different transliterations across attempts.
const WAKE_WORD_ALIASES = ["sakha", "saka", "sakhaa", "سکھا", "سکها", "सखा", "साखा", "सकहा"];

type BroadcastContext = {
  broadcastToConnIds: (
    event: string,
    payload: unknown,
    connIds: Set<string>,
    opts?: { dropIfSlow?: boolean },
  ) => void;
};

type WhisperPushEvent =
  | { kind: "transcript"; text: string }
  | { kind: "translation"; text: string }
  | { kind: "reply"; text: string }
  | { kind: "reminder"; text: string }
  | { kind: "stop" }
  | { kind: "error"; message: string };

type ActiveSession = {
  sessionId: string;
  connId: string;
  context: BroadcastContext;
  sttSession: RealtimeTranscriptionSession;
  wakeWords: string[];
  transcriptSegments: string[];
  // Index-aligned with transcriptSegments; each slot starts as the original-language text and is
  // overwritten in place once its translation resolves, so out-of-order completions can never
  // scramble conversation order - closeWhisperSession awaits pendingTranslations before reading
  // this array, and the owner's own English wake commands pass through the translator unchanged
  // rather than needing separate handling.
  translatedSegments: string[];
  pendingTranslations: Promise<void>[];
  remindedPersonNames: Set<string>;
};

const sessions = new Map<string, ActiveSession>();

function pushEvent(session: ActiveSession, event: WhisperPushEvent): void {
  session.context.broadcastToConnIds(
    WHISPER_EVENT,
    { sessionId: session.sessionId, ...event },
    new Set([session.connId]),
    { dropIfSlow: true },
  );
}

function scratchDir(): string {
  const dir = path.join(resolveStateDir(), "plugins", "meeting-intel", "_scratch-sessions");
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  return dir;
}

function collectText(payloads: Array<{ text?: string; isError?: boolean }> | undefined): string {
  return (payloads ?? [])
    .filter((p) => !p.isError && typeof p.text === "string")
    .map((p) => p.text ?? "")
    .join("\n")
    .trim();
}

// No fixed language list favoring any one language over another - the owner speaks with people
// across many Indian languages (Hindi, Kannada, Tamil, Telugu, Malayalam, Marwari, and others),
// switching unpredictably between them, sometimes within a single conversation. The model already
// auto-detects source language reliably; naming a "primary" pair biased it toward misreading other
// languages as that pair (observed live: Kannada speech transcribed using Hindi script/guesses).
const TRANSLATE_TO_ENGLISH_PROMPT =
  "You are a live translation engine. The input may be in any language - identify it automatically " +
  "and translate the user's message into English. Output ONLY " +
  "the translation, nothing else - no preamble, no quotes, no explanation. If the text is " +
  "already in English, output it unchanged.";

const TRANSLATE_MODEL = "gpt-5.4-mini";
const TRANSLATE_URL = "https://api.openai.com/v1/chat/completions";

// Direct OpenAI completion instead of an isolated-agent run (the pattern translation-session.ts
// still uses): a per-segment runEmbeddedAgent spin-up carries 6-8s of framework startup overhead
// (observed live: startup stages totalMs=8356, runtime-plugins alone 5936ms) before the model
// even sees the text - unacceptable when the result is spoken back live mid-conversation. Same
// model and prompt as the meeting-translator agent, same OpenAI credential surface the plugin
// already uses for realtime transcription; no tool access at all, so isolation is preserved.
//
// Streaming + early push: fires onFirstTokens as soon as ≥4 words accumulate (typically ~150ms
// after the request starts) so the phone starts TTS before the full translation arrives. The full
// response is returned for storage but the early partial is what gets spoken - acceptable for
// live interpretation where hearing the gist immediately matters more than completeness.
async function translateTextToEnglish(
  cfg: unknown,
  text: string,
  onFirstTokens?: (partial: string) => void,
): Promise<string> {
  const apiKey =
    process.env.OPENAI_API_KEY ||
    (await resolveProviderAuthProfileApiKey({ provider: "openai", cfg: cfg as never }));
  if (!apiKey) {
    throw new Error("OpenAI API key missing for live translation");
  }
  const { response, release } = await fetchWithSsrFGuard({
    url: TRANSLATE_URL,
    init: {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: TRANSLATE_MODEL,
        stream: true,
        max_tokens: 80,
        messages: [
          { role: "system", content: TRANSLATE_TO_ENGLISH_PROMPT },
          { role: "user", content: text },
        ],
      }),
    },
    auditContext: "meeting-intel-whisper-translate",
  });
  try {
    if (!response.ok) {
      throw new Error(`translation request failed (${response.status})`);
    }
    // SSE streaming path: read token deltas, fire onFirstTokens after ≥4 words to minimize
    // time-to-first-audio. Falls back to buffered JSON if response.body is unavailable.
    //
    // lineBuffer carries any trailing partial line across read() calls - an SSE "data: {...}"
    // line is not guaranteed to land inside a single TCP chunk. An earlier version split each
    // chunk's decoded text on "\n" independently with no carry-over, so any line straddling a
    // chunk boundary produced two unparseable JSON fragments that were silently dropped (caught
    // by the inner try/catch) - observed live as most spoken segments producing no audio at all
    // while only whichever segment happened to arrive in a single clean chunk got through.
    if (response.body) {
      let fullText = "";
      let firstFired = false;
      let lineBuffer = "";
      const decoder = new TextDecoder();
      const reader = response.body.getReader();
      const processLine = (line: string): boolean => {
        const trimmed = line.trim();
        if (!trimmed.startsWith("data: ")) return false;
        const payload = trimmed.slice(6);
        if (payload === "[DONE]") return true;
        try {
          const chunk = JSON.parse(payload) as {
            choices?: Array<{ delta?: { content?: string } }>;
          };
          const token = chunk.choices?.[0]?.delta?.content ?? "";
          if (token) {
            fullText += token;
            if (!firstFired && fullText.trim().split(/\s+/).length >= 4) {
              firstFired = true;
              onFirstTokens?.(fullText.trim());
            }
          }
        } catch {
          /* skip malformed SSE line */
        }
        return false;
      };
      try {
        outer: while (true) {
          const { done, value } = await reader.read();
          if (done) {
            if (lineBuffer) processLine(lineBuffer);
            break;
          }
          lineBuffer += decoder.decode(value, { stream: true });
          const lines = lineBuffer.split("\n");
          lineBuffer = lines.pop() ?? "";
          for (const line of lines) {
            if (processLine(line)) break outer;
          }
        }
      } finally {
        reader.releaseLock();
      }
      const result = fullText.trim();
      if (!firstFired && result) onFirstTokens?.(result);
      return result;
    }
    // Buffered fallback (e.g. if ssrf guard consumed the stream body before returning)
    const data = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const result = data.choices?.[0]?.message?.content?.trim() ?? "";
    if (result) onFirstTokens?.(result);
    return result;
  } finally {
    await release();
  }
}

async function translateSegment(params: {
  api: SakhaPluginApi;
  session: ActiveSession;
  text: string;
  index: number;
}): Promise<void> {
  try {
    let earlyPushed = false;
    const translated = await translateTextToEnglish(params.api.config, params.text, (partial) => {
      // Only push (= speak aloud on the phone) when the segment actually needed translating.
      // English pass-throughs must stay silent: the phone's own TTS voice re-enters its mic,
      // gets transcribed, "translated" unchanged, and spoken again - observed live as an endless
      // self-sustaining chatter loop that jammed the TTS queue minutes deep.
      if (normalizeForMatch(partial) !== normalizeForMatch(params.text)) {
        earlyPushed = true;
        params.session.translatedSegments[params.index] = partial;
        pushEvent(params.session, { kind: "translation", text: partial });
      }
    });
    // Always update stored segment with the final (more complete) translation for session record.
    if (translated) params.session.translatedSegments[params.index] = translated;
    // If early push already fired (partial was spoken), don't push again - one TTS per segment.
    if (
      !earlyPushed &&
      translated &&
      normalizeForMatch(translated) !== normalizeForMatch(params.text)
    ) {
      pushEvent(params.session, { kind: "translation", text: translated });
    }
    console.log(
      `[DEBUG-translate] text=${JSON.stringify(params.text)} translated=${JSON.stringify(translated)} earlyPushed=${earlyPushed} pushed=${earlyPushed || (!!translated && normalizeForMatch(translated) !== normalizeForMatch(params.text))}`,
    );
  } catch (err) {
    console.log(
      `[DEBUG-translate] ERROR text=${JSON.stringify(params.text)} err=${err instanceof Error ? err.stack : String(err)}`,
    );
    pushEvent(params.session, {
      kind: "error",
      message: `translation failed: ${err instanceof Error ? err.message : String(err)}`,
    });
  }
}

const WAKE_COMMAND_EXTRA_PROMPT =
  "You were just addressed by voice, mid-conversation, during a live meeting the owner is having " +
  "in person. Answer directly and concisely - your reply will be spoken aloud through the owner's " +
  "earpiece, so keep it short and skip any formatting, headers, or lists.";

async function handleWakeCommand(params: {
  api: SakhaPluginApi;
  session: ActiveSession;
  command: string;
}): Promise<void> {
  const cfg = params.api.config;
  const workspaceDir = resolveAgentWorkspaceDir(cfg, "main");
  const runId = `meeting-whisper-command-${params.session.sessionId}-${crypto.randomUUID()}`;
  try {
    const result = await params.api.runtime.agent.runEmbeddedAgent({
      sessionId: runId,
      sessionFile: path.join(scratchDir(), `${runId}.json`),
      agentId: "main",
      workspaceDir,
      config: cfg,
      extraSystemPrompt: WAKE_COMMAND_EXTRA_PROMPT,
      prompt: params.command,
      timeoutMs: 120_000,
      runId,
      // Per-call model override, not a config change: keeps main's full tools/identity/system
      // prompt (agentId stays "main") but swaps only this latency-sensitive live-conversation
      // call onto the same OpenAI model already used for translation, instead of main's
      // configured local qwen2.5:7b - observed live taking 2+ minutes on this CPU-only Mac,
      // unacceptable for a reply meant to be spoken back mid-conversation. main's default model
      // is untouched for every other surface (WhatsApp, app chat, etc.).
      model: "openai/gpt-5.4-mini",
    });
    const reply = collectText(result.payloads);
    if (reply) {
      pushEvent(params.session, { kind: "reply", text: reply });
    }
  } catch (err) {
    pushEvent(params.session, {
      kind: "error",
      message: `command failed: ${err instanceof Error ? err.message : String(err)}`,
    });
  }
}

// Cheap, dependency-free fuzzy match: normalized substring check in both directions, catching
// the common "heard first/last name only" or "heard a nickname variant" cases without pulling in
// a full string-distance library for what's ultimately a short candidate-name list per owner.
function normalizeForMatch(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function findMatchingPersonName(segment: string, candidates: string[]): string | undefined {
  const normalizedSegment = normalizeForMatch(segment);
  if (!normalizedSegment) {
    return undefined;
  }
  const segmentWords = new Set(normalizedSegment.split(" "));
  for (const candidate of candidates) {
    const normalizedCandidate = normalizeForMatch(candidate);
    if (!normalizedCandidate) {
      continue;
    }
    if (normalizedSegment.includes(normalizedCandidate)) {
      return candidate;
    }
    // Single-word candidate (e.g. a first name) matched as a whole word in the segment.
    if (!normalizedCandidate.includes(" ") && segmentWords.has(normalizedCandidate)) {
      return candidate;
    }
  }
  return undefined;
}

function maybeSurfaceReminder(session: ActiveSession, segment: string): void {
  const candidates = listKnownPersonNames();
  const matched = findMatchingPersonName(segment, candidates);
  if (!matched || session.remindedPersonNames.has(matched)) {
    return;
  }
  const records = queryDiscussionRecords({ personName: matched, limit: 1 });
  const record = records[0];
  if (!record) {
    return;
  }
  session.remindedPersonNames.add(matched);
  pushEvent(session, {
    kind: "reminder",
    text: `Last time with ${record.personName}: ${record.topic} - ${record.conclusion}`,
  });
}

// "Stop listening" can only ever be heard by this in-session transcript stream: the client's own
// VoiceWakeManager deliberately pauses itself for the mic-ownership duration of an active whisper
// session (see NodeRuntime.kt), so it can never hear the phrase that would end that same session.
// Without this special case, "stop listening" fell through to handleWakeCommand and got sent to
// `main` as a generic question it has no tool to act on - observed live as repeated stuck/timed-
// out main-agent chat runs with no way to actually end the session by voice.
const STOP_LISTENING_RE = /^stop\s+listening\b/i;
// A session is already active by the time any segment reaches this function (it's created before
// STT starts), so hearing "Sakha, start listening" again mid-conversation is always a redundant
// echo - either the phrase that opened this very session getting transcribed a beat late, or the
// owner absentmindedly repeating it. Without this guard it fell through to handleWakeCommand and
// burned a real ~14s main-agent turn (observed live: totalMs=14094, mostly runtime-plugins
// startup) for a phrase with no actual question in it, delaying every real translation queued
// behind it.
const START_LISTENING_RE = /^start\s+listening\b/i;

function handleTranscriptSegment(params: {
  api: SakhaPluginApi;
  session: ActiveSession;
  text: string;
}): void {
  const { api, session, text } = params;
  const index = session.transcriptSegments.length;
  session.transcriptSegments.push(text);
  session.translatedSegments.push(text); // placeholder until translateSegment resolves in place
  pushEvent(session, { kind: "transcript", text });
  session.pendingTranslations.push(translateSegment({ api, session, text, index }));

  const command = extractWakeCommand(text, session.wakeWords);
  if (command) {
    const trimmed = command.trim();
    if (STOP_LISTENING_RE.test(trimmed)) {
      pushEvent(session, { kind: "stop" });
      return;
    }
    if (START_LISTENING_RE.test(trimmed)) {
      return;
    }
    void handleWakeCommand({ api: params.api, session, command });
    return;
  }
  maybeSurfaceReminder(session, text);
}

export function createWhisperSession(params: {
  api: SakhaPluginApi;
  connId: string | undefined;
  context: BroadcastContext;
  wakeWords?: string[];
}): { sessionId: string } | { error: string } {
  if (!isMeetingTranslationEnabled()) {
    return {
      error:
        'Meeting whisper mode needs the same live-audio consent as meeting translation. Enable it first: "sakha meeting-intel translation-consent set on".',
    };
  }
  if (!params.connId) {
    return { error: "no connection id available for this request" };
  }

  const cfg = params.api.config;
  const provider = getRealtimeTranscriptionProvider("openai", cfg);
  if (!provider) {
    return { error: "the openai realtime transcription provider is not available" };
  }
  const rawConfig =
    (cfg as { talk?: { realtime?: { providers?: { openai?: Record<string, unknown> } } } }).talk
      ?.realtime?.providers?.openai ?? {};
  // No forced language here (unlike an earlier version of this code): the other participant may
  // be speaking Kannada, Hindi, Marwari, Telugu, Tamil, or Malayalam, and forcing English would
  // wreck transcription accuracy for their speech. Instead, a transcription prompt anchors the
  // model: without one it wandered wildly across unrelated languages (observed live - Hindi and
  // English speech transcribed as Japanese, Korean, Danish, Basque...), mangling the "Sakha"
  // wake word beyond even the WAKE_WORD_ALIASES list. Same trick the local whisper-cli config
  // already uses (--prompt Sakha). Wake-word matching is further hardened by those aliases and
  // the Unicode-safe boundary in wake-command-extractor.ts.
  const providerConfig = {
    ...(provider.resolveConfig?.({ cfg, rawConfig }) ?? rawConfig),
    // 24kHz PCM16 instead of the 8kHz mu-law default: telephone-quality audio measurably hurt
    // multilingual transcription accuracy (owner: "not able to catch words cleanly"). The Android
    // client's whisper capture matches this rate and sends raw PCM16 (MeetingWhisperManager).
    audioFormat: "pcm16",
    // 400ms instead of the 800ms default: cuts the mandatory post-utterance wait in half, which
    // is the largest single contributor to perceived translation lag (the VAD fires only after
    // this silence, then transcription + API translation add their own time on top).
    silenceDurationMs: 400,
    prompt:
      "This is a live in-person conversation. Speakers may switch freely between any of these " +
      "languages, in no particular order of frequency: Hindi, Kannada, Tamil, Telugu, Malayalam, " +
      "Marwari, English - sometimes mixing languages within the same sentence. Identify each " +
      "speaker's language independently rather than assuming it matches the previous segment. " +
      'The assistant\'s name "Sakha" may be spoken in any language - always spell it "Sakha" in ' +
      "Latin script regardless of the script used for the rest of the segment.",
  };
  if (!provider.isConfigured({ cfg, providerConfig })) {
    return { error: "openai realtime transcription is not configured (missing API key?)" };
  }

  const sessionId = crypto.randomUUID();
  const wakeWords = [...new Set([...(params.wakeWords ?? []), ...WAKE_WORD_ALIASES])];
  const session: ActiveSession = {
    sessionId,
    connId: params.connId,
    context: params.context,
    // Assigned immediately below; createSession's callbacks close over `session` by reference.
    sttSession: undefined as unknown as RealtimeTranscriptionSession,
    wakeWords,
    transcriptSegments: [],
    translatedSegments: [],
    pendingTranslations: [],
    remindedPersonNames: new Set(),
  };

  session.sttSession = provider.createSession({
    cfg,
    providerConfig,
    onTranscript: (transcript) => {
      handleTranscriptSegment({ api: params.api, session, text: transcript });
    },
    onError: (err) => {
      pushEvent(session, { kind: "error", message: err.message });
    },
  });
  sessions.set(sessionId, session);
  void session.sttSession.connect().catch((err: unknown) => {
    pushEvent(session, {
      kind: "error",
      message: `connect failed: ${err instanceof Error ? err.message : String(err)}`,
    });
  });
  return { sessionId };
}

export function appendWhisperAudio(
  sessionId: string,
  audioBase64: string,
): { ok: boolean; error?: string } {
  const session = sessions.get(sessionId);
  if (!session) {
    return { ok: false, error: "session not found" };
  }
  session.sttSession.sendAudio(Buffer.from(audioBase64, "base64"));
  return { ok: true };
}

const SUMMARIZE_EXTRA_PROMPT = [
  "You will be shown a raw meeting transcript. Summarize it for a durable record.",
  "Respond with EXACTLY three lines, each starting with the given label:",
  'PERSON: <the other participant\'s name if identifiable from the transcript, else "Unknown">',
  "TOPIC: <short topic/subject, one line>",
  "CONCLUSION: <what was concluded or decided, one to three sentences>",
  "No other text.",
].join(" ");

function parseSummary(text: string): { personName?: string; topic?: string; conclusion?: string } {
  const person = /^PERSON:\s*(.+)$/im.exec(text)?.[1]?.trim();
  const topic = /^TOPIC:\s*(.+)$/im.exec(text)?.[1]?.trim();
  const conclusion = /^CONCLUSION:\s*(.+)$/ims.exec(text)?.[1]?.trim();
  return { personName: person, topic, conclusion };
}

export async function closeWhisperSession(params: {
  api: SakhaPluginApi;
  sessionId: string;
  personName?: string;
  discussionDate?: string;
}): Promise<{ record: DiscussionRecord } | { error: string }> {
  const session = sessions.get(params.sessionId);
  if (!session) {
    return { error: "session not found" };
  }
  sessions.delete(params.sessionId);
  session.sttSession.close();

  // Waits for any translations still in flight so a segment spoken right before "stop listening"
  // isn't silently dropped from the stored (always-English) record.
  await Promise.allSettled(session.pendingTranslations);
  const fullTranscript = session.translatedSegments.join("\n").trim();
  if (!fullTranscript) {
    return { error: "no transcript was captured" };
  }

  const cfg = params.api.config;
  const workspaceDir = resolveAgentWorkspaceDir(cfg, SUMMARIZER_AGENT_ID);
  const runId = `meeting-whisper-summarize-${session.sessionId}`;
  let summaryText = "";
  try {
    const result = await params.api.runtime.agent.runEmbeddedAgent({
      sessionId: runId,
      sessionFile: path.join(scratchDir(), `${runId}.json`),
      agentId: SUMMARIZER_AGENT_ID,
      workspaceDir,
      config: cfg,
      toolsAllow: [],
      extraSystemPrompt: SUMMARIZE_EXTRA_PROMPT,
      prompt: fullTranscript,
      timeoutMs: 180_000,
      runId,
      disableTools: true,
    });
    summaryText = collectText(result.payloads);
  } catch {
    summaryText = ""; // falls back to raw-transcript conclusion below
  }

  const parsed = parseSummary(summaryText);
  const record = createDiscussionRecord({
    personName: params.personName?.trim() || parsed.personName || "Unknown",
    discussionDate: params.discussionDate?.trim() || new Date().toISOString().slice(0, 10),
    topic: parsed.topic || "Live meeting-whisper session",
    conclusion: parsed.conclusion || fullTranscript.slice(0, 500),
    rawTranscript: fullTranscript,
    source: "owner-explicit",
  });
  return { record };
}
