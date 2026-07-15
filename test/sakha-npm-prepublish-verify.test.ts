import { describe, expect, it } from "vitest";
import {
  openSakhaNpmPrepublishVerifyUsage,
  parseSakhaNpmPrepublishVerifyArgs,
} from "../scripts/sakha-npm-prepublish-verify.ts";

describe("parseSakhaNpmPrepublishVerifyArgs", () => {
  it("supports help, optional versions, and package-manager separators", () => {
    expect(parseSakhaNpmPrepublishVerifyArgs(["--help"])).toEqual({
      help: true,
      tarballPath: "",
    });
    expect(parseSakhaNpmPrepublishVerifyArgs(["sakha.tgz"])).toEqual({
      help: false,
      tarballPath: "sakha.tgz",
    });
    expect(parseSakhaNpmPrepublishVerifyArgs(["--", "sakha.tgz", "2026.3.23"])).toEqual({
      expectedVersion: "2026.3.23",
      help: false,
      tarballPath: "sakha.tgz",
    });
  });

  it("rejects missing, option-like, and extra arguments before installing", () => {
    expect(() => parseSakhaNpmPrepublishVerifyArgs([])).toThrow(
      openSakhaNpmPrepublishVerifyUsage(),
    );
    expect(() => parseSakhaNpmPrepublishVerifyArgs(["--tag"])).toThrow(
      "Unknown sakha npm prepublish verifier option: --tag",
    );
    expect(() => parseSakhaNpmPrepublishVerifyArgs(["sakha.tgz", "--tag"])).toThrow(
      "Unknown sakha npm prepublish verifier option: --tag",
    );
    expect(() => parseSakhaNpmPrepublishVerifyArgs(["sakha.tgz", "2026.3.23", "extra"])).toThrow(
      "Unexpected sakha npm prepublish verifier argument: extra",
    );
  });
});
