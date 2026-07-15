import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDiscussionRecord } from "./discussion-db.js";
import { setMeetingTranslationEnabled } from "./translation-consent-db.js";

const { getRealtimeTranscriptionProviderMock, fetchWithSsrFGuardMock } = vi.hoisted(() => ({
  getRealtimeTranscriptionProviderMock: vi.fn(),
  fetchWithSsrFGuardMock: vi.fn(),
}));

vi.mock("sakha/plugin-sdk/realtime-transcription", () => ({
  getRealtimeTranscriptionProvider: getRealtimeTranscriptionProviderMock,
}));

// Per-segment live translation calls OpenAI directly (not via runEmbeddedAgent); keep tests
// offline with a canned pass-through response.
vi.mock("sakha/plugin-sdk/ssrf-runtime", () => ({
  fetchWithSsrFGuard: fetchWithSsrFGuardMock,
}));

vi.mock("sakha/plugin-sdk/provider-auth", () => ({
  resolveProviderAuthProfileApiKey: vi.fn().mockResolvedValue("sk-test"),
}));

const { createWhisperSession } = await import("./whisper-session.js");

function fakeApi(
  runEmbeddedAgent = vi.fn().mockResolvedValue({ payloads: [{ text: "a reply" }] }),
) {
  return {
    config: {},
    runtime: { agent: { runEmbeddedAgent } },
  } as never;
}

function fakeContext() {
  return { broadcastToConnIds: vi.fn() };
}

function setupProvider() {
  let capturedOnTranscript: ((text: string) => void) | undefined;
  const fakeSttSession = {
    connect: vi.fn().mockResolvedValue(undefined),
    sendAudio: vi.fn(),
    close: vi.fn(),
    isConnected: () => true,
  };
  getRealtimeTranscriptionProviderMock.mockReturnValue({
    isConfigured: () => true,
    createSession: vi.fn((opts: { onTranscript: (text: string) => void }) => {
      capturedOnTranscript = opts.onTranscript;
      return fakeSttSession;
    }),
  });
  return { getOnTranscript: () => capturedOnTranscript };
}

describe("createWhisperSession consent + provider gating", () => {
  beforeEach(() => {
    setMeetingTranslationEnabled(false);
    getRealtimeTranscriptionProviderMock.mockReset();
  });

  it("refuses when consent is disabled", () => {
    const result = createWhisperSession({
      api: fakeApi(),
      connId: "conn-1",
      context: fakeContext(),
    });
    expect(result).toMatchObject({ error: expect.stringContaining("consent") });
  });

  it("succeeds once consent is on and the provider is configured", () => {
    setMeetingTranslationEnabled(true);
    setupProvider();
    const result = createWhisperSession({
      api: fakeApi(),
      connId: "conn-1",
      context: fakeContext(),
    });
    expect(result).toMatchObject({ sessionId: expect.any(String) });
  });
});

describe("whisper session per-segment reactions", () => {
  beforeEach(() => {
    setMeetingTranslationEnabled(true);
    getRealtimeTranscriptionProviderMock.mockReset();
    fetchWithSsrFGuardMock.mockReset();
    fetchWithSsrFGuardMock.mockImplementation(async (params: { init: { body: string } }) => {
      // Echo the segment back unchanged, like the real prompt does for English input.
      const body = JSON.parse(params.init.body) as { messages: Array<{ content: string }> };
      const userText = body.messages[1]?.content ?? "";
      return {
        response: new Response(JSON.stringify({ choices: [{ message: { content: userText } }] }), {
          status: 200,
        }),
        release: vi.fn(),
      };
    });
  });

  it("routes a 'Sakha, ...' segment to a real main agent turn and pushes the reply", async () => {
    const { getOnTranscript } = setupProvider();
    const runEmbeddedAgent = vi.fn().mockResolvedValue({ payloads: [{ text: "It is 3pm." }] });
    const context = fakeContext();
    createWhisperSession({ api: fakeApi(runEmbeddedAgent), connId: "conn-1", context });

    getOnTranscript()?.("hey sakha what time is it");
    // Wake-command handling is fire-and-forget async; flush microtasks.
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(runEmbeddedAgent).toHaveBeenCalledWith(
      expect.objectContaining({ agentId: "main", prompt: "what time is it" }),
    );
    // toolsAllow/disableTools must NOT be set, so main keeps its full configured tool access.
    // Every segment also triggers a translation call (agentId "meeting-translator", toolsAllow:
    // []), so find the main-agent call specifically rather than assuming call order.
    const mainCall = runEmbeddedAgent.mock.calls.find(
      (call) => (call[0] as Record<string, unknown>).agentId === "main",
    )?.[0] as Record<string, unknown>;
    expect(mainCall.toolsAllow).toBeUndefined();
    expect(mainCall.disableTools).toBeUndefined();

    expect(context.broadcastToConnIds).toHaveBeenCalledWith(
      "plugin.meeting-intel.whisper.event",
      expect.objectContaining({ kind: "reply", text: "It is 3pm." }),
      new Set(["conn-1"]),
      expect.anything(),
    );
  });

  it("surfaces a spoken reminder when a segment mentions a known person, and only once per session", () => {
    setupProvider();
    createDiscussionRecord({
      personName: "Priya Sharma",
      discussionDate: "2026-07-01",
      topic: "Vendor contract",
      conclusion: "Agreed to renew at the same rate.",
    });
    const context = fakeContext();
    const result = createWhisperSession({ api: fakeApi(), connId: "conn-1", context });
    if ("error" in result) {
      throw new Error(result.error);
    }

    const onTranscript = (
      getRealtimeTranscriptionProviderMock.mock.results[0]?.value.createSession as ReturnType<
        typeof vi.fn
      >
    ).mock.calls[0]?.[0]?.onTranscript as (text: string) => void;

    onTranscript("so I was talking to priya sharma yesterday");
    expect(context.broadcastToConnIds).toHaveBeenCalledWith(
      "plugin.meeting-intel.whisper.event",
      expect.objectContaining({ kind: "reminder", text: expect.stringContaining("Priya Sharma") }),
      expect.anything(),
      expect.anything(),
    );

    (context.broadcastToConnIds as ReturnType<typeof vi.fn>).mockClear();
    onTranscript("priya sharma again came up");
    expect(context.broadcastToConnIds).not.toHaveBeenCalledWith(
      "plugin.meeting-intel.whisper.event",
      expect.objectContaining({ kind: "reminder" }),
      expect.anything(),
      expect.anything(),
    );
  });

  it("does not surface a reminder for an unrelated segment", () => {
    setupProvider();
    createDiscussionRecord({
      personName: "Priya Sharma",
      discussionDate: "2026-07-01",
      topic: "Vendor contract",
      conclusion: "Agreed to renew at the same rate.",
    });
    const context = fakeContext();
    createWhisperSession({ api: fakeApi(), connId: "conn-1", context });
    const onTranscript = (
      getRealtimeTranscriptionProviderMock.mock.results[0]?.value.createSession as ReturnType<
        typeof vi.fn
      >
    ).mock.calls[0]?.[0]?.onTranscript as (text: string) => void;

    onTranscript("the weather has been nice lately");
    expect(context.broadcastToConnIds).not.toHaveBeenCalledWith(
      "plugin.meeting-intel.whisper.event",
      expect.objectContaining({ kind: "reminder" }),
      expect.anything(),
      expect.anything(),
    );
  });
});
