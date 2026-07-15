// Irc tests cover monitor plugin behavior.
import { describe, expect, it } from "vitest";
import { resolveIrcInboundTarget } from "./monitor.js";

describe("irc monitor inbound target", () => {
  it("keeps channel target for group messages", () => {
    expect(
      resolveIrcInboundTarget({
        target: "#sakha",
        senderNick: "alice",
      }),
    ).toEqual({
      isGroup: true,
      target: "#sakha",
      rawTarget: "#sakha",
    });
  });

  it("maps DM target to sender nick and preserves raw target", () => {
    expect(
      resolveIrcInboundTarget({
        target: "sakha-bot",
        senderNick: "alice",
      }),
    ).toEqual({
      isGroup: false,
      target: "alice",
      rawTarget: "sakha-bot",
    });
  });

  it("falls back to raw target when sender nick is empty", () => {
    expect(
      resolveIrcInboundTarget({
        target: "sakha-bot",
        senderNick: " ",
      }),
    ).toEqual({
      isGroup: false,
      target: "sakha-bot",
      rawTarget: "sakha-bot",
    });
  });
});
