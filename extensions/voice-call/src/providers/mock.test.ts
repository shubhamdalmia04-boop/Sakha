// Voice Call tests cover mock plugin behavior.
import { describe, expect, it } from "vitest";
import type { WebhookContext } from "../types.js";
import { MockProvider } from "./mock.js";

function createWebhookContext(rawBody: string): WebhookContext {
  return {
    headers: {},
    rawBody,
    url: "http://localhost/voice/webhook",
    method: "POST",
    query: {},
  };
}

describe("MockProvider", () => {
  it("preserves explicit falsy event values", () => {
    const provider = new MockProvider();
    const beforeParse = Date.now();
    const result = provider.parseWebhookEvent(
      createWebhookContext(
        JSON.stringify({
          events: [
            {
              id: "evt-error",
              type: "call.error",
              callId: "call-1",
              timestamp: 0,
              error: "",
              retryable: false,
            },
            {
              id: "evt-ended",
              type: "call.ended",
              callId: "call-2",
              reason: "",
            },
            {
              id: "evt-speech",
              type: "call.speech",
              callId: "call-3",
              transcript: "",
              isFinal: false,
            },
          ],
        }),
      ),
    );
    const afterParse = Date.now();
    const endedTimestamp = result.events[1]?.timestamp;
    const speechTimestamp = result.events[2]?.timestamp;

    expect(result.events).toEqual([
      {
        id: "evt-error",
        type: "call.error",
        callId: "call-1",
        providerCallId: undefined,
        timestamp: 0,
        error: "",
        retryable: false,
      },
      {
        id: "evt-ended",
        type: "call.ended",
        callId: "call-2",
        providerCallId: undefined,
        timestamp: endedTimestamp,
        reason: "",
      },
      {
        id: "evt-speech",
        type: "call.speech",
        callId: "call-3",
        providerCallId: undefined,
        timestamp: speechTimestamp,
        transcript: "",
        isFinal: false,
        confidence: undefined,
      },
    ]);
    expect(endedTimestamp).toBeGreaterThanOrEqual(beforeParse);
    expect(endedTimestamp).toBeLessThanOrEqual(afterParse);
    expect(speechTimestamp).toBeGreaterThanOrEqual(beforeParse);
    expect(speechTimestamp).toBeLessThanOrEqual(afterParse);
  });

  it("resolves callId from providerCallId so later events find calls the caller can't name", () => {
    const provider = new MockProvider();

    // Simulates a caller who doesn't know the manager mints its own internal
    // callId on first registration (see manager/events.ts createWebhookCall)
    // and instead reuses an arbitrary client-side id across both events.
    const result = provider.parseWebhookEvent(
      createWebhookContext(
        JSON.stringify({
          event: {
            type: "call.answered",
            callId: "client-side-id-that-does-not-match-anything",
            providerCallId: "mock-call-1",
          },
        }),
      ),
    );

    expect(result.events[0]?.callId).toBe("mock-call-1");
    expect(result.events[0]?.providerCallId).toBe("mock-call-1");
  });

  it("rejects events with neither callId nor providerCallId", () => {
    const provider = new MockProvider();

    const result = provider.parseWebhookEvent(
      createWebhookContext(JSON.stringify({ event: { type: "call.answered" } })),
    );

    expect(result.events).toEqual([]);
  });
});
