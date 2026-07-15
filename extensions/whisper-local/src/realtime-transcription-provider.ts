// Local-only realtime transcription backed by whisper.cpp (whisper-server). No network calls,
// no cloud fallback: this is the only realtime transcription provider this fork registers
// (jarvis-spec.md Phase 4, principle #3: local Whisper only, fail loudly rather than fall back).
//
// Uses whisper-server (keeps the model resident) instead of spawning whisper-cli per tick.
// whisper-cli reloads the model from disk on every invocation; measured cost on this machine
// was ~2.5s per tick vs ~1.1s steady-state through whisper-server for the same audio - dictation
// re-transcribes the whole growing buffer on every tick, so that per-call reload overhead was
// compounding directly into how long it took a reply to reach chat.
import { type ChildProcessByStdio, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Readable } from "node:stream";
import type {
  RealtimeTranscriptionProviderConfig,
  RealtimeTranscriptionProviderPlugin,
  RealtimeTranscriptionSession,
  RealtimeTranscriptionSessionCreateRequest,
} from "sakha/plugin-sdk/realtime-transcription";
import { ulawToPcm16 } from "./ulaw.js";
import { pcm16ToWav } from "./wav.js";

type WhisperServerProcess = ChildProcessByStdio<null, Readable, Readable>;

// The Homebrew/Linux-style /usr/local/bin default has no Windows analog (no standard install
// location, no .exe suffix) - Windows users are expected to build/install whisper-server
// themselves and are pointed at a per-user install root under %LOCALAPPDATA% rather than a
// system path requiring admin rights, matching how other Windows-side binaries in this fork
// are resolved (see docs/platforms/windows.md).
function resolveDefaultBinaryPath(): string {
  if (process.platform === "win32") {
    return path.join(os.homedir(), "AppData", "Local", "sakha", "whisper", "whisper-server.exe");
  }
  return "/usr/local/bin/whisper-server";
}

const DEFAULT_BINARY_PATH = resolveDefaultBinaryPath();
const DEFAULT_MODEL_PATH = path.join(os.homedir(), ".sakha/jarvis/whisper-models/ggml-base.en.bin");
const DEFAULT_SERVER_PORT = 8_090;
const SERVER_STARTUP_TIMEOUT_MS = 15_000;
// Must match the Gateway relay's fixed wire format (RELAY_INPUT_SAMPLE_RATE_HZ
// in src/gateway/talk-transcription-relay.ts) so assertRelayInputAudioConfig
// does not reject session creation. whisper-cli resamples internally, so
// feeding it 8kHz audio transcribes exactly as well as 16kHz (verified).
const DEFAULT_SAMPLE_RATE = 8_000;
// The Android client's dictation flush timer (transcriptIdleFlushMs in
// MicCaptureManager.kt) treats "no new partial for N ms" as end-of-utterance.
// This interval must stay comfortably under that so mid-sentence pauses do
// not get misread as the user finishing early. It also bounds how much new
// audio the close()-triggered final pass sees beyond the last partial - a
// wide gap here is why the client sometimes replaces the last word or two
// (its "transcript" event resubmits when the final pass differs from the
// last partial). Tighter tick = smaller gap = fewer surprise corrections.
const DEFAULT_CHUNK_INTERVAL_MS = 500;
const DEFAULT_MAX_BUFFER_MS = 30_000;
const TRANSCRIBE_TIMEOUT_MS = 15_000;
// Biases whisper.cpp's decoder toward the assistant's name so it does not get
// misheard as a similar-sounding word. Free accuracy win: whisper's --prompt
// only conditions decoding, it does not slow down inference the way a bigger
// model would.
const DEFAULT_INITIAL_PROMPT = "Sakha";
// whisper.cpp's windowing tends to clip the first word or two when speech
// starts right at byte 0 with no lead-in silence (observed: command truncated
// mid-word). Padding a short silence buffer at the front gives the model a
// clean attack point without re-recording anything the client already sent.
const LEADING_SILENCE_MS = 300;

function buildLeadingSilence(sampleRate: number): Buffer {
  const samples = Math.floor((sampleRate * LEADING_SILENCE_MS) / 1000);
  return Buffer.alloc(samples * 2); // 16-bit silence is all-zero bytes
}
// whisper.cpp emits bracketed/parenthesized non-speech annotations for
// silence and background noise (e.g. "[BLANK_AUDIO]", "(music)"). Dictation
// has no VAD gate, so every tick would otherwise forward these as real
// transcripts and spam the agent with junk turns.
const NON_SPEECH_PATTERN = /^[[(].*[)\]]$/;

function isNonSpeechFiller(text: string): boolean {
  const trimmed = text.trim();
  return trimmed.length === 0 || NON_SPEECH_PATTERN.test(trimmed);
}

type WhisperLocalConfig = {
  binaryPath: string;
  modelPath: string;
  sampleRate: number;
  chunkIntervalMs: number;
  maxBufferMs: number;
  initialPrompt: string;
  serverPort: number;
};

function normalizeConfig(rawConfig: RealtimeTranscriptionProviderConfig): WhisperLocalConfig {
  const raw = (rawConfig ?? {}) as Record<string, unknown>;
  return {
    binaryPath: typeof raw.binaryPath === "string" ? raw.binaryPath : DEFAULT_BINARY_PATH,
    modelPath: typeof raw.modelPath === "string" ? raw.modelPath : DEFAULT_MODEL_PATH,
    sampleRate: typeof raw.sampleRate === "number" ? raw.sampleRate : DEFAULT_SAMPLE_RATE,
    chunkIntervalMs:
      typeof raw.chunkIntervalMs === "number" ? raw.chunkIntervalMs : DEFAULT_CHUNK_INTERVAL_MS,
    maxBufferMs: typeof raw.maxBufferMs === "number" ? raw.maxBufferMs : DEFAULT_MAX_BUFFER_MS,
    initialPrompt:
      typeof raw.initialPrompt === "string" ? raw.initialPrompt : DEFAULT_INITIAL_PROMPT,
    serverPort: typeof raw.serverPort === "number" ? raw.serverPort : DEFAULT_SERVER_PORT,
  };
}

// Module-level singleton: one whisper-server child process serves every dictation
// session for the process lifetime, so the model is loaded once, not once per tick.
let activeServer: { port: number; ready: Promise<void>; child: WhisperServerProcess } | null = null;

// whisper-server prints its model-load progress to stdout/stderr but never
// logs an explicit "ready"/"listening" line, so readiness can only be
// detected by polling the HTTP port until it actually answers.
async function pollUntilReady(port: number, child: WhisperServerProcess): Promise<void> {
  const deadline = Date.now() + SERVER_STARTUP_TIMEOUT_MS;
  let exitCode: number | null = null;
  child.on("exit", (code) => {
    exitCode = code;
  });
  while (Date.now() < deadline) {
    if (exitCode !== null) {
      throw new Error(`whisper-server exited before becoming ready (code ${exitCode})`);
    }
    try {
      const res = await fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(500) });
      if (res.status < 500) {
        return;
      }
    } catch {
      // Not accepting connections yet; retry until the deadline.
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error("whisper-server did not become ready in time");
}

function startServer(config: WhisperLocalConfig) {
  const child = spawn(
    config.binaryPath,
    [
      "-m",
      config.modelPath,
      "--host",
      "127.0.0.1",
      "--port",
      String(config.serverPort),
      "--prompt",
      config.initialPrompt,
    ],
    { stdio: ["ignore", "pipe", "pipe"] },
  );
  child.on("exit", () => {
    activeServer = null;
  });

  const ready = pollUntilReady(config.serverPort, child);
  return { port: config.serverPort, ready, child };
}

async function ensureServer(config: WhisperLocalConfig): Promise<number> {
  const server = activeServer ?? (activeServer = startServer(config));
  await server.ready;
  return server.port;
}

async function transcribeWav(config: WhisperLocalConfig, wav: Buffer): Promise<string> {
  const port = await ensureServer(config);
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(wav)], { type: "audio/wav" }), "audio.wav");
  form.append("response_format", "text");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TRANSCRIBE_TIMEOUT_MS);
  try {
    const res = await fetch(`http://127.0.0.1:${port}/inference`, {
      method: "POST",
      body: form,
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`whisper-server returned HTTP ${res.status}`);
    }
    return (await res.text()).trim();
  } finally {
    clearTimeout(timer);
  }
}

function createWhisperLocalSession(
  config: WhisperLocalConfig,
  callbacks: RealtimeTranscriptionSessionCreateRequest,
): RealtimeTranscriptionSession {
  let connected = false;
  let chunks: Buffer[] = [];
  let totalBytes = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let transcribing = false;
  let lastEmitted = "";
  const bytesPerMs = (config.sampleRate * 2) / 1000; // 16-bit mono PCM
  const maxBufferBytes = Math.floor(config.maxBufferMs * bytesPerMs);

  const runPass = async (): Promise<string> => {
    const padded = Buffer.concat([buildLeadingSilence(config.sampleRate), ...chunks]);
    const wav = pcm16ToWav(padded, config.sampleRate);
    return transcribeWav(config, wav);
  };

  const scheduleTick = () => {
    if (timer) {
      return;
    }
    timer = setTimeout(async () => {
      timer = undefined;
      if (!connected || transcribing || chunks.length === 0) {
        if (connected) {
          scheduleTick();
        }
        return;
      }
      transcribing = true;
      try {
        const text = await runPass();
        if (text && !isNonSpeechFiller(text) && text !== lastEmitted) {
          lastEmitted = text;
          callbacks.onPartial?.(text);
        }
      } catch (err) {
        callbacks.onError?.(err instanceof Error ? err : new Error(String(err)));
      } finally {
        transcribing = false;
        if (connected) {
          scheduleTick();
        }
      }
    }, config.chunkIntervalMs);
  };

  return {
    async connect() {
      connected = true;
      scheduleTick();
    },
    sendAudio(audio: Buffer) {
      if (!connected) {
        return;
      }
      // The Gateway relay always delivers g711_ulaw/8000 (RELAY_INPUT_ENCODING),
      // never raw PCM, so every chunk must be decoded before buffering.
      const pcm = ulawToPcm16(audio);
      chunks.push(pcm);
      totalBytes += pcm.length;
      while (totalBytes > maxBufferBytes && chunks.length > 1) {
        const dropped = chunks.shift();
        totalBytes -= dropped?.length ?? 0;
      }
    },
    close() {
      if (!connected) {
        return;
      }
      connected = false;
      if (timer) {
        clearTimeout(timer);
        timer = undefined;
      }
      if (chunks.length === 0) {
        return;
      }
      runPass()
        .then((text) => {
          if (text && !isNonSpeechFiller(text)) {
            callbacks.onTranscript?.(text);
          }
        })
        .catch((err) => {
          callbacks.onError?.(err instanceof Error ? err : new Error(String(err)));
        });
    },
    isConnected() {
      return connected;
    },
  };
}

export function buildWhisperLocalRealtimeTranscriptionProvider(): RealtimeTranscriptionProviderPlugin {
  return {
    id: "whisper-local",
    label: "Local Whisper (whisper.cpp)",
    aliases: ["whisper", "whisper-cpp"],
    autoSelectOrder: 10,
    resolveConfig: ({ rawConfig }) => normalizeConfig(rawConfig),
    isConfigured: ({ providerConfig }) => {
      const config = normalizeConfig(providerConfig);
      return fs.existsSync(config.binaryPath) && fs.existsSync(config.modelPath);
    },
    createSession: (req) => {
      const config = normalizeConfig(req.providerConfig);
      if (!fs.existsSync(config.binaryPath)) {
        throw new Error(
          `whisper-local: binary not found at ${config.binaryPath}. Local STT is hard-locked ` +
            "and does not fall back to any cloud provider; install whisper.cpp to restore voice input.",
        );
      }
      if (!fs.existsSync(config.modelPath)) {
        throw new Error(`whisper-local: model not found at ${config.modelPath}.`);
      }
      return createWhisperLocalSession(config, req);
    },
  };
}
