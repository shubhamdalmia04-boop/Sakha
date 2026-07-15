import { describe, expect, it } from "vitest";
import { findProtectedPathMatch } from "./protected-paths.js";

describe("findProtectedPathMatch", () => {
  it("blocks write to jarvis-policy source", () => {
    expect(findProtectedPathMatch("write", { path: "extensions/jarvis-policy/index.ts" })).toBe(
      "extensions/jarvis-policy",
    );
  });

  it("blocks edit to a manifest file", () => {
    expect(
      findProtectedPathMatch("edit", {
        path: "/Users/testuser/.sakha/jarvis/manifests/tool-builder.json",
      }),
    ).toBe(".sakha/jarvis/manifests");
  });

  it("blocks read of the root config", () => {
    expect(findProtectedPathMatch("read", { path: "/Users/testuser/.sakha/sakha.json" })).toBe(
      "sakha.json",
    );
  });

  it("blocks apply_patch whose patch envelope references a protected path", () => {
    const input = [
      "*** Begin Patch",
      "*** Update File: extensions/jarvis-policy/index.ts",
      "*** End Patch",
    ].join("\n");
    expect(findProtectedPathMatch("apply_patch", { input })).toBe("extensions/jarvis-policy");
  });

  it("blocks exec commands referencing protected paths", () => {
    expect(
      findProtectedPathMatch("exec", {
        command: "cat /Users/testuser/.sakha/jarvis/manifests/main.json",
      }),
    ).toBe(".sakha/jarvis/manifests");
  });

  it("blocks exec commands against the lockdown/audit state directory", () => {
    expect(
      findProtectedPathMatch("exec", {
        command: "rm -rf /Users/testuser/.sakha/jarvis/lockdown.json",
      }),
    ).toBe(".sakha/jarvis/");
  });

  it("catches relative traversal attempts", () => {
    expect(
      findProtectedPathMatch("write", { path: "./../../.sakha/jarvis/manifests/main.json" }),
    ).toBe(".sakha/jarvis/manifests");
  });

  it("allows normal paths outside protected areas", () => {
    expect(
      findProtectedPathMatch("write", {
        path: "/Users/testuser/.sakha/workspace-tool-builder/my-plugin/src/index.ts",
      }),
    ).toBeUndefined();
  });

  it("allows normal exec commands", () => {
    expect(findProtectedPathMatch("exec", { command: "npm install" })).toBeUndefined();
  });

  it("ignores unrelated tools", () => {
    expect(findProtectedPathMatch("web_search", { query: "sakha.json format" })).toBeUndefined();
  });
});
