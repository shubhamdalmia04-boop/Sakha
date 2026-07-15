// Activation name tests cover wake/activation name normalization for talk mode.
import { describe, expect, it } from "vitest";
import {
  isSupportedRealtimeVoiceActivationName,
  matchRealtimeVoiceActivationName,
  normalizeRealtimeVoiceActivationNamePrefix,
  normalizeSupportedRealtimeVoiceActivationName,
  sortRealtimeVoiceActivationNames,
} from "./activation-name.js";

describe("realtime voice activation names", () => {
  it("normalizes and validates one- or two-word activation names", () => {
    expect(normalizeSupportedRealtimeVoiceActivationName("  Sakha  ")).toBe("sakha");
    expect(normalizeSupportedRealtimeVoiceActivationName("Open Sakha")).toBe("open sakha");
    expect(normalizeSupportedRealtimeVoiceActivationName("Sakha Bot Helper")).toBeUndefined();
    expect(isSupportedRealtimeVoiceActivationName("Sakha Bot")).toBe(true);
    expect(isSupportedRealtimeVoiceActivationName("Sakha Bot Helper")).toBe(false);
    expect(normalizeRealtimeVoiceActivationNamePrefix("Sakha Bot Helper")).toBe("Sakha Bot");
  });

  it("matches and strips leading exact activation names", () => {
    expect(matchRealtimeVoiceActivationName("Hey, Molty, ship it", ["molty"])).toEqual({
      allowed: true,
      activationName: "molty",
      edge: "leading",
      heardName: "molty",
      match: "exact",
      text: "ship it",
    });
  });

  it("matches and strips trailing exact activation names", () => {
    expect(matchRealtimeVoiceActivationName("ship it, Sakha Bot", ["sakha bot"])).toEqual({
      allowed: true,
      activationName: "sakha bot",
      edge: "trailing",
      heardName: "sakha bot",
      match: "exact",
      text: "ship it",
    });
  });

  it("accepts bounded fuzzy matches at the transcript edge", () => {
    expect(matchRealtimeVoiceActivationName("Malty, what changed?", ["molty"])).toMatchObject({
      allowed: true,
      activationName: "molty",
      edge: "leading",
      heardName: "malty",
      match: "fuzzy",
      text: "what changed?",
    });
    expect(matchRealtimeVoiceActivationName("what changed, Malty?", ["molty"])).toMatchObject({
      allowed: true,
      activationName: "molty",
      edge: "trailing",
      heardName: "malty",
      match: "fuzzy",
      text: "what changed",
    });
    expect(matchRealtimeVoiceActivationName("what changed, Marty?", ["molty"])).toMatchObject({
      allowed: true,
      activationName: "molty",
      edge: "trailing",
      heardName: "marty",
      match: "fuzzy",
      text: "what changed",
    });
  });

  it("does not accept fuzzy trailing matches in ambient speech", () => {
    expect(
      matchRealtimeVoiceActivationName("I miss the nonsensical German ranting from Multy.", [
        "molty",
      ]),
    ).toBeUndefined();
    expect(matchRealtimeVoiceActivationName("I agree, mostly.", ["molty"])).toBeUndefined();
    expect(matchRealtimeVoiceActivationName("the room is damp, moldy.", ["molty"])).toBeUndefined();
    expect(matchRealtimeVoiceActivationName("the room is damp, moldy?", ["molty"])).toBeUndefined();
    expect(matchRealtimeVoiceActivationName("what changed, Malty.", ["molty"])).toBeUndefined();
  });

  it("does not fuzzy match inside a larger phrase without an edge boundary", () => {
    expect(matchRealtimeVoiceActivationName("maltiness is not a wake name", ["molty"])).toBe(
      undefined,
    );
  });

  it("prefers longer activation names first", () => {
    expect(sortRealtimeVoiceActivationNames(["sakha", "sakha bot", "sakha"])).toEqual([
      "sakha bot",
      "sakha",
      "sakha",
    ]);
    expect(matchRealtimeVoiceActivationName("Sakha Bot, status", ["sakha", "sakha bot"])).toEqual({
      allowed: true,
      activationName: "sakha bot",
      edge: "leading",
      heardName: "sakha bot",
      match: "exact",
      text: "status",
    });
  });
});
