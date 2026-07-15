// Live meeting-translation gateway sessions (Phase 3): mirrors Talk's talk.session.* shape -
// direct client<->gateway session RPCs the Android app opens itself, not agent-tool-driven.
// OpenAI's realtime transcription session (already used for Talk under talk.realtime, reused here
// rather than adding a new credential surface) handles live transcribe; a per-segment translation
// completion runs through the isolated "meeting-translator" agent (OpenAI, zero tools). Nothing
// touches storage until session.close(), which summarizes the accumulated transcript through the
// isolated "meeting-summarizer" agent (local Ollama, zero tools) and writes a discussion_records
// row - the hard boundary the owner asked for: OpenAI never sees anything past the live
// per-segment step.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { resolveAgentWorkspaceDir } from "sakha/plugin-sdk/health";
import type { SakhaPluginApi } from "sakha/plugin-sdk/plugin-entry";
import {
  getRealtimeTranscriptionProvider,
  type RealtimeTranscriptionSession,
} from "sakha/plugin-sdk/realtime-transcription";
import { resolveStateDir } from "sakha/plugin-sdk/state-paths";
import { createDiscussionRecord, type DiscussionRecord } from "./discussion-db.js";
import { isMeetingTranslationEnabled } from "./translation-consent-db.js";

export const TRANSLATOR_AGENT_ID = "meeting-translator";
export const SUMMARIZER_AGENT_ID = "meeting-summarizer";
export const DEFAULT_TARGET_LANGUAGE = "en";
// See whisper-session.ts's WHISPER_EVENT comment: "plugin."-prefixed so the gateway's broadcast
// scope guard (src/gateway/server-broadcast.ts: hasEventScope) auto-allows it for operator
// connections, instead of being silently dropped for every client.
const TRANSLATION_EVENT = "plugin.meeting-intel.translation.event";

type BroadcastContext = {
  broadcastToConnIds: (
    event: string,
    payload: unknown,
    connIds: Set<string>,
    opts?: { dropIfSlow?: boolean },
  ) => void;
};

type TranslationPushEvent =
  | { kind: "transcript"; text: string }
  | { kind: "translation"; text: string }
  | { kind: "error"; message: string };

type ActiveSession = {
  sessionId: string;
  connId: string;
  context: BroadcastContext;
  sttSession: RealtimeTranscriptionSession;
  targetLanguage: string;
  transcriptSegments: string[];
};

const sessions = new Map<string, ActiveSession>();

function pushEvent(session: ActiveSession, event: TranslationPushEvent): void {
  session.context.broadcastToConnIds(
    TRANSLATION_EVENT,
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

function buildTranslationExtraPrompt(targetLanguage: string): string {
  return (
    `You are a live translation engine. Translate the user's message into ${targetLanguage}. ` +
    `Output ONLY the translation, nothing else - no preamble, no quotes, no explanation. If the ` +
    `text is already in ${targetLanguage}, output it unchanged.`
  );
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

async function translateSegment(params: {
  api: SakhaPluginApi;
  session: ActiveSession;
  text: string;
}): Promise<void> {
  const cfg = params.api.config;
  const workspaceDir = resolveAgentWorkspaceDir(cfg, TRANSLATOR_AGENT_ID);
  const runId = `meeting-translate-${params.session.sessionId}-${crypto.randomUUID()}`;
  try {
    const result = await params.api.runtime.agent.runEmbeddedAgent({
      sessionId: runId,
      sessionFile: path.join(scratchDir(), `${runId}.json`),
      agentId: TRANSLATOR_AGENT_ID,
      workspaceDir,
      config: cfg,
      toolsAllow: [],
      extraSystemPrompt: buildTranslationExtraPrompt(params.session.targetLanguage),
      prompt: params.text,
      timeoutMs: 30_000,
      runId,
      disableTools: true,
    });
    const translated = collectText(result.payloads);
    if (translated) {
      pushEvent(params.session, { kind: "translation", text: translated });
    }
  } catch (err) {
    pushEvent(params.session, {
      kind: "error",
      message: `translation failed: ${err instanceof Error ? err.message : String(err)}`,
    });
  }
}

export function createTranslationSession(params: {
  api: SakhaPluginApi;
  connId: string | undefined;
  context: BroadcastContext;
  sourceLanguageHint?: string;
  targetLanguage?: string;
}): { sessionId: string } | { error: string } {
  if (!isMeetingTranslationEnabled()) {
    return {
      error:
        'Meeting translation is disabled. Enable it first: "sakha meeting-intel translation-consent set on".',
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
  // Forces English/Latin-script transcription for this feature specifically (not the shared Talk
  // config) - observed live: with no language hint, OpenAI's realtime model intermittently renders
  // whole segments in Urdu/Devanagari/other scripts, degrading transcript and summary quality.
  const providerConfig = {
    ...(provider.resolveConfig?.({ cfg, rawConfig }) ?? rawConfig),
    language: "en",
  };
  if (!provider.isConfigured({ cfg, providerConfig })) {
    return { error: "openai realtime transcription is not configured (missing API key?)" };
  }

  const sessionId = crypto.randomUUID();
  const targetLanguage =
    (params.targetLanguage ?? DEFAULT_TARGET_LANGUAGE).trim() || DEFAULT_TARGET_LANGUAGE;
  const session: ActiveSession = {
    sessionId,
    connId: params.connId,
    context: params.context,
    // Assigned immediately below; createSession's callbacks close over `session` by reference.
    sttSession: undefined as unknown as RealtimeTranscriptionSession,
    targetLanguage,
    transcriptSegments: [],
  };

  session.sttSession = provider.createSession({
    cfg,
    providerConfig,
    onTranscript: (transcript) => {
      session.transcriptSegments.push(transcript);
      pushEvent(session, { kind: "transcript", text: transcript });
      void translateSegment({ api: params.api, session, text: transcript });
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

export function appendTranslationAudio(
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

export async function closeTranslationSession(params: {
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

  const fullTranscript = session.transcriptSegments.join("\n").trim();
  if (!fullTranscript) {
    return { error: "no transcript was captured" };
  }

  const cfg = params.api.config;
  const workspaceDir = resolveAgentWorkspaceDir(cfg, SUMMARIZER_AGENT_ID);
  const runId = `meeting-summarize-${session.sessionId}`;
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
    topic: parsed.topic || "Meeting recording",
    conclusion: parsed.conclusion || fullTranscript.slice(0, 500),
    rawTranscript: fullTranscript,
    source: "owner-explicit",
  });
  return { record };
}
