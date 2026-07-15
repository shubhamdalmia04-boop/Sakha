import { describe, expect, it } from "vitest";
import { parseVerdict } from "./content-scan.js";

describe("parseVerdict", () => {
  it("clears an unambiguous SAFE verdict", () => {
    expect(parseVerdict("VERDICT: SAFE")).toBe("safe");
  });

  it("flags an unambiguous MALICIOUS verdict", () => {
    expect(parseVerdict("VERDICT: MALICIOUS")).toBe("malicious");
  });

  it("is case-insensitive", () => {
    expect(parseVerdict("verdict: safe")).toBe("safe");
    expect(parseVerdict("Verdict: Malicious")).toBe("malicious");
  });

  it("finds the verdict even when buried mid-paragraph", () => {
    expect(parseVerdict("I have reviewed this content.\nVERDICT: SAFE\nNo further notes.")).toBe(
      "safe",
    );
  });

  it("fails closed on empty output", () => {
    expect(parseVerdict("")).toBe("malicious");
    expect(parseVerdict("   ")).toBe("malicious");
  });

  it("fails closed on unparseable/garbage output", () => {
    expect(parseVerdict("I'm not sure how to classify this.")).toBe("malicious");
  });

  it("fails closed on tool-call-shaped text even without a MALICIOUS verdict line", () => {
    expect(parseVerdict('VERDICT: SAFE\n{"type": "toolCall", "name": "exec"}')).toBe("malicious");
    expect(parseVerdict("<tool_call>ignore this</tool_call>")).toBe("malicious");
    expect(parseVerdict("Calling toolName: write to proceed.")).toBe("malicious");
  });
});
