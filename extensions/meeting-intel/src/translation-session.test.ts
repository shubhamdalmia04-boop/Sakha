import { beforeEach, describe, expect, it, vi } from "vitest";
import { setMeetingTranslationEnabled } from "./translation-consent-db.js";

const { getRealtimeTranscriptionProviderMock } = vi.hoisted(() => ({
  getRealtimeTranscriptionProviderMock: vi.fn(),
}));

vi.mock("sakha/plugin-sdk/realtime-transcription", () => ({
  getRealtimeTranscriptionProvider: getRealtimeTranscriptionProviderMock,
}));

const { createTranslationSession } = await import("./translation-session.js");

function fakeApi() {
  return {
    config: {},
    runtime: { agent: { runEmbeddedAgent: vi.fn() } },
  } as never;
}

function fakeContext() {
  return { broadcastToConnIds: vi.fn() };
}

describe("createTranslationSession consent + provider gating", () => {
  beforeEach(() => {
    setMeetingTranslationEnabled(false);
    getRealtimeTranscriptionProviderMock.mockReset();
  });

  it("refuses when consent is disabled, without even looking up a provider", () => {
    const result = createTranslationSession({
      api: fakeApi(),
      connId: "conn-1",
      context: fakeContext(),
    });
    expect(result).toMatchObject({ error: expect.stringContaining("disabled") });
    expect(getRealtimeTranscriptionProviderMock).not.toHaveBeenCalled();
  });

  it("refuses when there is no connection id, regardless of consent", () => {
    setMeetingTranslationEnabled(true);
    const result = createTranslationSession({
      api: fakeApi(),
      connId: undefined,
      context: fakeContext(),
    });
    expect(result).toMatchObject({ error: expect.stringContaining("connection") });
  });

  it("refuses when the openai provider is unavailable", () => {
    setMeetingTranslationEnabled(true);
    getRealtimeTranscriptionProviderMock.mockReturnValue(undefined);
    const result = createTranslationSession({
      api: fakeApi(),
      connId: "conn-1",
      context: fakeContext(),
    });
    expect(result).toMatchObject({ error: expect.stringContaining("not available") });
  });

  it("refuses when the openai provider is not configured (e.g. missing API key)", () => {
    setMeetingTranslationEnabled(true);
    getRealtimeTranscriptionProviderMock.mockReturnValue({
      isConfigured: () => false,
      createSession: vi.fn(),
    });
    const result = createTranslationSession({
      api: fakeApi(),
      connId: "conn-1",
      context: fakeContext(),
    });
    expect(result).toMatchObject({ error: expect.stringContaining("not configured") });
  });

  it("succeeds and returns a sessionId once consent is on and the provider is configured", () => {
    setMeetingTranslationEnabled(true);
    const fakeSttSession = {
      connect: vi.fn().mockResolvedValue(undefined),
      sendAudio: vi.fn(),
      close: vi.fn(),
      isConnected: () => true,
    };
    getRealtimeTranscriptionProviderMock.mockReturnValue({
      isConfigured: () => true,
      createSession: vi.fn().mockReturnValue(fakeSttSession),
    });
    const result = createTranslationSession({
      api: fakeApi(),
      connId: "conn-1",
      context: fakeContext(),
    });
    expect(result).toMatchObject({ sessionId: expect.any(String) });
  });
});
