// Failure output tests cover CLI error formatting and failure summaries.
import { describe, expect, it } from "vitest";
import { formatCliFailureLines } from "./failure-output.js";

describe("formatCliFailureLines", () => {
  it("shows a concise reason and recovery commands by default", () => {
    const lines = formatCliFailureLines({
      title: "Could not start the CLI.",
      error: new Error("config file is invalid"),
      argv: ["node", "sakha", "status"],
      env: {},
    });

    expect(lines).toEqual([
      "[sakha] Could not start the CLI.",
      "[sakha] Reason: config file is invalid",
      "[sakha] Debug: set SAKHA_DEBUG=1 to include the stack trace.",
      "[sakha] Try: sakha doctor",
      "[sakha] Help: sakha --help",
    ]);
  });

  it("prints stack details when debug output is requested", () => {
    const lines = formatCliFailureLines({
      title: "The CLI command failed.",
      error: new Error("boom"),
      env: { SAKHA_DEBUG: "1" },
    });

    expect(lines.slice(0, 4)).toEqual([
      "[sakha] The CLI command failed.",
      "[sakha] Reason: boom",
      "[sakha] Stack:",
      "[sakha] Error: boom",
    ]);
    expect(lines.join("\n")).toContain("Error: boom");
  });
});
