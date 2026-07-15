import { describe, expect, it } from "vitest";
import { extractWakeCommand } from "./wake-command-extractor.js";

describe("extractWakeCommand", () => {
  const cases: Array<{ text: string; triggers: string[]; expected: string | undefined }> = [
    { text: "Sakha what time is it", triggers: ["sakha"], expected: "what time is it" },
    { text: "hey sakha, what time is it", triggers: ["sakha"], expected: "what time is it" },
    { text: "SAKHA stop listening", triggers: ["sakha"], expected: "stop listening" },
    { text: "just some unrelated talk", triggers: ["sakha"], expected: undefined },
    { text: "sakha", triggers: ["sakha"], expected: undefined },
    { text: "", triggers: ["sakha"], expected: undefined },
    { text: "start listening please", triggers: ["start listening"], expected: "please" },
    { text: "  ", triggers: ["sakha"], expected: undefined },
    { text: "sakha!!! what's up", triggers: ["sakha"], expected: "what's up" },
    { text: "talking about sakhaland today", triggers: ["sakha"], expected: undefined },
  ];

  for (const { text, triggers, expected } of cases) {
    it(`"${text}" with triggers [${triggers.join(",")}] -> ${JSON.stringify(expected)}`, () => {
      expect(extractWakeCommand(text, triggers)).toBe(expected);
    });
  }

  it("returns undefined when no trigger words are configured", () => {
    expect(extractWakeCommand("sakha do something", [])).toBeUndefined();
  });
});
