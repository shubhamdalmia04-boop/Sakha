import { describe, expect, it } from "vitest";
import { parseArgs } from "../../scripts/docs-sync-publish.mjs";

describe("docs-sync-publish", () => {
  it("parses docs sync provenance args", () => {
    expect(
      parseArgs([
        "--target",
        "generated-docs",
        "--source-repo",
        "sakha/sakha",
        "--source-sha",
        "abc123",
        "--sakhahub-repo",
        "../sakhahub",
        "--sakhahub-source-repo",
        "sakha/sakhahub",
        "--sakhahub-source-sha",
        "def456",
      ]),
    ).toMatchObject({
      sakhahubRepo: "../sakhahub",
      sakhahubSourceRepo: "sakha/sakhahub",
      sakhahubSourceSha: "def456",
      sourceRepo: "sakha/sakha",
      sourceSha: "abc123",
      target: "generated-docs",
    });
  });

  it("rejects missing docs sync option values", () => {
    for (const flag of [
      "--target",
      "--source-repo",
      "--source-sha",
      "--sakhahub-repo",
      "--sakhahub-source-repo",
      "--sakhahub-source-sha",
    ]) {
      expect(() => parseArgs([flag])).toThrow(`${flag} requires a value`);
      expect(() => parseArgs([flag, "--target", "generated-docs"])).toThrow(
        `${flag} requires a value`,
      );
      expect(() => parseArgs([flag, "-h"])).toThrow(`${flag} requires a value`);
    }
  });
});
