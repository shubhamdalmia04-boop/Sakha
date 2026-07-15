// Error output tests cover program-level error display and exit messaging.
import { describe, expect, it } from "vitest";
import { formatCliParseErrorOutput } from "./error-output.js";

describe("formatCliParseErrorOutput", () => {
  it("explains unknown commands with root help and plugin hints", () => {
    const output = formatCliParseErrorOutput("error: unknown command 'wat'\n", {
      argv: ["node", "sakha", "wat"],
    });

    expect(output).toBe(
      'Sakha does not know the command "wat".\nTry: sakha --help\nPlugin command? sakha plugins list\nDocs: https://docs.sakha.ai/cli\n',
    );
  });

  it("suggests close known commands for unknown commands", () => {
    const output = formatCliParseErrorOutput("error: unknown command 'upate'\n", {
      argv: ["node", "sakha", "upate"],
    });

    expect(output).toBe(
      'Sakha does not know the command "upate".\nDid you mean this?\n  sakha update\nTry: sakha --help\nPlugin command? sakha plugins list\nDocs: https://docs.sakha.ai/cli\n',
    );
  });

  it("suggests explicit aliases for common adjacent terminology", () => {
    const output = formatCliParseErrorOutput("error: unknown command 'upgrade'\n", {
      argv: ["node", "sakha", "upgrade"],
    });

    expect(output).toContain("Did you mean this?\n  sakha update\n");
  });

  it("preserves active profile context in command suggestions", () => {
    const originalProfile = process.env.SAKHA_PROFILE;
    process.env.SAKHA_PROFILE = "work";
    try {
      const output = formatCliParseErrorOutput("error: unknown command 'doctr'\n", {
        argv: ["node", "sakha", "doctr"],
      });

      expect(output).toContain("Did you mean this?\n  sakha --profile work doctor\n");
    } finally {
      if (originalProfile === undefined) {
        delete process.env.SAKHA_PROFILE;
      } else {
        process.env.SAKHA_PROFILE = originalProfile;
      }
    }
  });

  it("points unknown options at the active command help", () => {
    const output = formatCliParseErrorOutput("error: unknown option '--wat'\n", {
      argv: ["node", "sakha", "channels", "status", "--wat"],
    });

    expect(output).toBe(
      'Sakha does not recognize option "--wat".\nTry: sakha channels status --help\n',
    );
  });

  it("points missing required arguments at command help", () => {
    const output = formatCliParseErrorOutput("error: missing required argument 'name'\n", {
      argv: ["node", "sakha", "plugins", "install"],
    });

    expect(output).toBe('Missing required argument "name".\nTry: sakha plugins install --help\n');
  });
});
