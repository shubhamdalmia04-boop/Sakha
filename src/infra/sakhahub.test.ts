// Covers SakhaHub metadata and artifact fetch helpers.
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { MAX_TIMER_TIMEOUT_MS } from "@sakha/normalization-core/number-coercion";
import { afterEach, describe, expect, it, vi } from "vitest";
import { withTempDir } from "../test-helpers/temp-dir.js";
import { captureEnv, setTestEnvValue } from "../test-utils/env.js";
import {
  downloadSakhaHubPackageArchive,
  downloadSakhaHubSkillArchive,
  downloadSakhaHubSkillArchiveUrl,
  fetchSakhaHubSkillDetail,
  fetchSakhaHubSkillInstallResolution,
  fetchSakhaHubSkillCard,
  fetchSakhaHubSkillSecurityVerdicts,
  fetchSakhaHubPackageArtifact,
  fetchSakhaHubPackageSecurity,
  fetchSakhaHubSkillVerification,
  normalizeSakhaHubSha256Integrity,
  normalizeSakhaHubSha256Hex,
  parseSakhaHubPluginSpec,
  resolveSakhaHubAuthToken,
  resolveLatestVersionFromPackage,
  satisfiesGatewayMinimum,
  satisfiesPluginApiRange,
  searchSakhaHubSkills,
} from "./sakhahub.js";

async function expectPathMissing(targetPath: string): Promise<void> {
  let statError: unknown;
  try {
    await fs.stat(targetPath);
  } catch (error) {
    statError = error;
  }
  if (statError === undefined) {
    throw new Error(`Expected ${targetPath} to be missing`);
  }
  expect((statError as { code?: unknown }).code).toBe("ENOENT");
}

function createStalledBodyResponse(params: {
  headers: HeadersInit;
  firstChunk: Uint8Array;
  status?: number;
  statusText?: string;
}): {
  response: Response;
  cancel: ReturnType<typeof vi.fn>;
} {
  const cancel = vi.fn();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(params.firstChunk);
    },
    cancel(reason) {
      cancel(reason);
    },
  });
  return {
    response: new Response(body, {
      status: params.status ?? 200,
      statusText: params.statusText,
      headers: params.headers,
    }),
    cancel,
  };
}

describe("sakhahub helpers", () => {
  const originalEnv = captureEnv(["HOME", "XDG_CONFIG_HOME"]);

  afterEach(() => {
    delete process.env.SAKHA_SAKHAHUB_URL;
    delete process.env.SAKHA_SAKHAHUB_TOKEN;
    delete process.env.SAKHAHUB_TOKEN;
    delete process.env.SAKHAHUB_AUTH_TOKEN;
    delete process.env.SAKHA_SAKHAHUB_CONFIG_PATH;
    delete process.env.SAKHAHUB_CONFIG_PATH;
    delete process.env.CLAWDHUB_CONFIG_PATH;
    originalEnv.restore();
  });

  it("parses explicit SakhaHub package specs", () => {
    expect(parseSakhaHubPluginSpec("sakhahub:demo")).toEqual({
      name: "demo",
    });
    expect(parseSakhaHubPluginSpec("sakhahub:demo@1.2.3")).toEqual({
      name: "demo",
      version: "1.2.3",
    });
    expect(parseSakhaHubPluginSpec("sakhahub:@scope/pkg")).toEqual({
      name: "@scope/pkg",
    });
    expect(parseSakhaHubPluginSpec("sakhahub:@scope/pkg@1.2.3")).toEqual({
      name: "@scope/pkg",
      version: "1.2.3",
    });
    expect(parseSakhaHubPluginSpec("sakhahub:demo@")).toBeNull();
    expect(parseSakhaHubPluginSpec("sakhahub:@scope/pkg@")).toBeNull();
    expect(parseSakhaHubPluginSpec("@scope/pkg")).toBeNull();
  });

  it("resolves latest versions from latestVersion before tags", () => {
    expect(
      resolveLatestVersionFromPackage({
        package: {
          name: "demo",
          displayName: "Demo",
          family: "code-plugin",
          channel: "official",
          isOfficial: true,
          createdAt: 0,
          updatedAt: 0,
          latestVersion: "1.2.3",
          tags: { latest: "1.2.2" },
        },
      }),
    ).toBe("1.2.3");
    expect(
      resolveLatestVersionFromPackage({
        package: {
          name: "demo",
          displayName: "Demo",
          family: "code-plugin",
          channel: "official",
          isOfficial: true,
          createdAt: 0,
          updatedAt: 0,
          tags: { latest: "1.2.2" },
        },
      }),
    ).toBe("1.2.2");
  });

  it("checks plugin api ranges without semver dependency", () => {
    expect(satisfiesPluginApiRange("1.2.3", "^1.2.0")).toBe(true);
    expect(satisfiesPluginApiRange("1.9.0", ">=1.2.0 <2.0.0")).toBe(true);
    expect(satisfiesPluginApiRange("2.0.0", "^1.2.0")).toBe(false);
    expect(satisfiesPluginApiRange("1.1.9", ">=1.2.0")).toBe(false);
    expect(satisfiesPluginApiRange("2026.3.22", ">=2026.3.22")).toBe(true);
    expect(satisfiesPluginApiRange("2026.3.21", ">=2026.3.22")).toBe(false);
    expect(satisfiesPluginApiRange("invalid", "^1.2.0")).toBe(false);
  });

  it("treats Sakha release correction versions as stable plugin API hosts", () => {
    expect(satisfiesPluginApiRange("2026.5.3-1", ">=2026.5.3")).toBe(true);
    expect(satisfiesPluginApiRange("2026.5.32-1", ">=2026.5.32")).toBe(true);
    expect(satisfiesPluginApiRange("2026.5.3-2", ">=2026.5.3")).toBe(true);
    expect(satisfiesPluginApiRange("2026.5.3-beta.1", ">=2026.5.3")).toBe(true);
    expect(satisfiesPluginApiRange("2026.5.3-alpha.1", ">=2026.5.3")).toBe(true);
    expect(satisfiesPluginApiRange("2026.5.3-rc.1", ">=2026.5.3")).toBe(true);
    expect(satisfiesPluginApiRange("2026.5.2-beta.1", ">=2026.5.3")).toBe(false);
  });

  it("preserves prerelease ordering for explicit plugin API prerelease floors", () => {
    expect(satisfiesPluginApiRange("2026.3.24-beta.1", ">=2026.3.24-beta.2")).toBe(false);
    expect(satisfiesPluginApiRange("2026.3.24-beta.2", ">=2026.3.24-beta.2")).toBe(true);
    expect(satisfiesPluginApiRange("2026.3.24-1", ">=2026.3.24-beta.2")).toBe(true);
    expect(satisfiesPluginApiRange("2026.3.24", ">=2026.3.24-beta.2")).toBe(true);
    expect(satisfiesPluginApiRange("2026.3.24-beta.1", ">=2026.3.24")).toBe(true);
  });

  it("accepts legacy bare major.minor plugin api ranges as lower bounds", () => {
    expect(satisfiesPluginApiRange("2026.5.2", "2026.4")).toBe(true);
    expect(satisfiesPluginApiRange("2026.4.0", "2026.4")).toBe(true);
    expect(satisfiesPluginApiRange("2026.3.99", "2026.4")).toBe(false);
    expect(satisfiesPluginApiRange("2026.5.2", "=2026.4")).toBe(false);
    expect(satisfiesPluginApiRange("invalid", "2026.4")).toBe(false);
  });

  it.each(["*", "x", "X", "=*", "=x", ">=*", ">=x", "<=*", "^*", "~*"] as const)(
    "accepts plugin api wildcard range %s for valid runtime versions",
    (range) => {
      expect(satisfiesPluginApiRange("2026.3.24", range)).toBe(true);
      expect(satisfiesPluginApiRange("1.0.0", range)).toBe(true);
    },
  );

  it("keeps wildcard plugin api ranges intersected with concrete comparators", () => {
    expect(satisfiesPluginApiRange("2026.3.24", "* >=2026.3.22")).toBe(true);
    expect(satisfiesPluginApiRange("2026.3.21", "* >=2026.3.22")).toBe(false);
    expect(satisfiesPluginApiRange("2026.3.24", "x <2026.3.24")).toBe(false);
  });

  it("rejects invalid runtime versions and impossible wildcard comparators", () => {
    expect(satisfiesPluginApiRange("invalid", "*")).toBe(false);
    expect(satisfiesPluginApiRange("2026.3.24", ">*")).toBe(false);
    expect(satisfiesPluginApiRange("2026.3.24", "<*")).toBe(false);
  });

  it("checks min gateway versions with loose host labels", () => {
    expect(satisfiesGatewayMinimum("2026.3.22", "2026.3.0")).toBe(true);
    expect(satisfiesGatewayMinimum("Sakha 2026.3.22", "2026.3.0")).toBe(true);
    expect(satisfiesGatewayMinimum("2026.2.9", "2026.3.0")).toBe(false);
    expect(satisfiesGatewayMinimum("unknown", "2026.3.0")).toBe(false);
  });

  it("normalizes raw SakhaHub SHA-256 hashes into integrity strings", () => {
    const hex = "039058c6f2c0cb492c533b0a4d14ef77cc0f78abccced5287d84a1a2011cfb81";
    const integrity = "sha256-A5BYxvLAy0ksUzsKTRTvd8wPeKvMztUofYShogEc+4E=";
    const unpaddedIntegrity = "sha256-A5BYxvLAy0ksUzsKTRTvd8wPeKvMztUofYShogEc+4E";
    expect(normalizeSakhaHubSha256Integrity(hex)).toBe(integrity);
    expect(normalizeSakhaHubSha256Integrity(`sha256:${hex}`)).toBe(integrity);
    expect(normalizeSakhaHubSha256Integrity(integrity)).toBe(integrity);
    expect(normalizeSakhaHubSha256Integrity(unpaddedIntegrity)).toBe(integrity);
    expect(normalizeSakhaHubSha256Integrity(`sha256=${hex}`)).toBeNull();
    expect(normalizeSakhaHubSha256Integrity("sha256-a=")).toBeNull();
    expect(normalizeSakhaHubSha256Integrity("not-a-hash")).toBeNull();
  });

  it("normalizes SakhaHub SHA-256 hex values", () => {
    expect(normalizeSakhaHubSha256Hex("AA".repeat(32))).toBe("aa".repeat(32));
    expect(normalizeSakhaHubSha256Hex("not-a-hash")).toBeNull();
  });

  it("resolves SakhaHub auth token from config.json", async () => {
    await withTempDir({ prefix: "sakha-sakhahub-config-" }, async (configRoot) => {
      const configPath = path.join(configRoot, "sakhahub", "config.json");
      process.env.SAKHA_SAKHAHUB_CONFIG_PATH = configPath;
      await fs.mkdir(path.dirname(configPath), { recursive: true });
      await fs.writeFile(configPath, JSON.stringify({ auth: { token: "cfg-token-123" } }), "utf8");

      await expect(resolveSakhaHubAuthToken()).resolves.toBe("cfg-token-123");
    });
  });

  it("resolves SakhaHub auth token from the legacy config path override", async () => {
    await withTempDir({ prefix: "sakha-clawdhub-config-" }, async (configRoot) => {
      const configPath = path.join(configRoot, "config.json");
      process.env.CLAWDHUB_CONFIG_PATH = configPath;
      await fs.writeFile(configPath, JSON.stringify({ token: "legacy-token-123" }), "utf8");

      await expect(resolveSakhaHubAuthToken()).resolves.toBe("legacy-token-123");
    });
  });

  it.runIf(process.platform === "darwin")(
    "resolves SakhaHub auth token from the macOS Application Support path",
    async () => {
      await withTempDir({ prefix: "sakha-sakhahub-home-" }, async (fakeHome) => {
        const configPath = path.join(
          fakeHome,
          "Library",
          "Application Support",
          "sakhahub",
          "config.json",
        );
        const homedirSpy = vi.spyOn(os, "homedir").mockReturnValue(fakeHome);
        try {
          await fs.mkdir(path.dirname(configPath), { recursive: true });
          await fs.writeFile(configPath, JSON.stringify({ token: "macos-token-123" }), "utf8");

          await expect(resolveSakhaHubAuthToken()).resolves.toBe("macos-token-123");
        } finally {
          homedirSpy.mockRestore();
        }
      });
    },
  );

  it.runIf(process.platform === "darwin")(
    "falls back to XDG_CONFIG_HOME on macOS when Application Support has no config",
    async () => {
      await withTempDir({ prefix: "sakha-sakhahub-home-" }, async (fakeHome) => {
        await withTempDir({ prefix: "sakha-sakhahub-xdg-" }, async (xdgRoot) => {
          const configPath = path.join(xdgRoot, "sakhahub", "config.json");
          const homedirSpy = vi.spyOn(os, "homedir").mockReturnValue(fakeHome);
          setTestEnvValue("XDG_CONFIG_HOME", xdgRoot);
          try {
            await fs.mkdir(path.dirname(configPath), { recursive: true });
            await fs.writeFile(configPath, JSON.stringify({ token: "xdg-token-123" }), "utf8");

            await expect(resolveSakhaHubAuthToken()).resolves.toBe("xdg-token-123");
          } finally {
            homedirSpy.mockRestore();
          }
        });
      });
    },
  );

  it("injects resolved auth token into SakhaHub requests", async () => {
    process.env.SAKHA_SAKHAHUB_TOKEN = "env-token-123";
    const fetchImpl = async (input: string | URL | Request, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : String(input);
      expect(url).toContain("/api/v1/search");
      expect(new Headers(init?.headers).get("Authorization")).toBe("Bearer env-token-123");
      return new Response(JSON.stringify({ results: [] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    };

    await expect(searchSakhaHubSkills({ query: "calendar", fetchImpl })).resolves.toStrictEqual([]);
  });

  it("preserves the configured SakhaHub base URL path prefix", async () => {
    process.env.SAKHA_SAKHAHUB_URL = "https://internal.example.com/sakhahub";
    let requestedUrl = "";

    await expect(
      searchSakhaHubSkills({
        query: "calendar",
        fetchImpl: async (input) => {
          requestedUrl = input instanceof Request ? input.url : String(input);
          return new Response(JSON.stringify({ results: [] }), {
            status: 200,
            headers: { "content-type": "application/json" },
          });
        },
      }),
    ).resolves.toStrictEqual([]);

    const url = new URL(requestedUrl);
    expect(url.origin).toBe("https://internal.example.com");
    expect(url.pathname).toBe("/sakhahub/api/v1/search");
    expect(url.searchParams.get("q")).toBe("calendar");
  });

  it("sends owner-qualified skill detail lookups as slug plus ownerHandle", async () => {
    let requestedUrl = "";

    await expect(
      fetchSakhaHubSkillDetail({
        slug: "weather",
        ownerHandle: "demo-owner",
        fetchImpl: async (input) => {
          requestedUrl = input instanceof Request ? input.url : String(input);
          return new Response(
            JSON.stringify({
              skill: {
                slug: "weather",
                displayName: "Weather",
                createdAt: 1,
                updatedAt: 2,
              },
            }),
            { headers: { "content-type": "application/json" } },
          );
        },
      }),
    ).resolves.toMatchObject({ skill: { slug: "weather" } });

    const url = new URL(requestedUrl);
    expect(url.pathname).toBe("/api/v1/skills/weather");
    expect(url.searchParams.get("ownerHandle")).toBe("demo-owner");
  });

  it("sends owner-qualified skill install resolution lookups as slug plus ownerHandle", async () => {
    let requestedUrl = "";

    await expect(
      fetchSakhaHubSkillInstallResolution({
        slug: "weather",
        ownerHandle: "demo-owner",
        fetchImpl: async (input) => {
          requestedUrl = input instanceof Request ? input.url : String(input);
          return new Response(
            JSON.stringify({
              ok: true,
              slug: "weather",
              installKind: "archive",
              archive: {
                version: "1.0.0",
                downloadUrl: "https://sakhahub.ai/api/v1/download?slug=weather&version=1.0.0",
              },
            }),
            { headers: { "content-type": "application/json" } },
          );
        },
      }),
    ).resolves.toMatchObject({ ok: true, slug: "weather" });

    const url = new URL(requestedUrl);
    expect(url.pathname).toBe("/api/v1/skills/weather/install");
    expect(url.searchParams.get("ownerHandle")).toBe("demo-owner");
  });

  it("fetches skill verification reports and lets version take precedence over tag", async () => {
    let requestedUrl = "";
    const envelope = {
      schema: "sakhahub.skill.verify.v1",
      ok: true,
      decision: "pass",
      reasons: [],
      skill: { slug: "agentreceipt", displayName: "Agent Receipt" },
      publisher: { handle: "sakha" },
      version: { version: "1.2.3", tag: "stable" },
      card: {
        available: true,
        url: "https://sakhahub.ai/api/v1/skills/agentreceipt/card?version=1.2.3",
      },
      artifact: {
        sourceFingerprint: "source-fp",
        bundleFingerprints: ["generated-bundle-fp"],
      },
      provenance: null,
      security: { status: "clean" },
      signature: { status: "unsigned" },
    };

    await expect(
      fetchSakhaHubSkillVerification({
        slug: "agentreceipt",
        version: "1.2.3",
        tag: "stable",
        fetchImpl: async (input) => {
          requestedUrl = input instanceof Request ? input.url : String(input);
          return new Response(JSON.stringify(envelope), {
            status: 200,
            headers: { "content-type": "application/json" },
          });
        },
      }),
    ).resolves.toEqual(envelope);

    const url = new URL(requestedUrl);
    expect(url.pathname).toBe("/api/v1/skills/agentreceipt/verify");
    expect(url.searchParams.get("version")).toBe("1.2.3");
    expect(url.searchParams.has("tag")).toBe(false);
  });

  it("sends owner-qualified skill verification lookups as slug plus ownerHandle", async () => {
    let requestedUrl = "";

    await expect(
      fetchSakhaHubSkillVerification({
        slug: "weather",
        ownerHandle: "demo-owner",
        version: "1.0.0",
        fetchImpl: async (input) => {
          requestedUrl = input instanceof Request ? input.url : String(input);
          return new Response(
            JSON.stringify({
              schema: "sakhahub.skill.verify.v1",
              ok: true,
              decision: "pass",
              reasons: [],
              skill: {},
              publisher: {},
              version: {},
              card: {},
              artifact: {},
              provenance: {},
              security: {},
              signature: {},
            }),
            { headers: { "content-type": "application/json" } },
          );
        },
      }),
    ).resolves.toMatchObject({ schema: "sakhahub.skill.verify.v1" });

    const url = new URL(requestedUrl);
    expect(url.pathname).toBe("/api/v1/skills/weather/verify");
    expect(url.searchParams.get("ownerHandle")).toBe("demo-owner");
    expect(url.searchParams.get("version")).toBe("1.0.0");
  });

  it("posts bulk skill security verdict requests", async () => {
    let requestedUrl = "";
    let requestedInit: RequestInit | undefined;
    const envelope = {
      schema: "sakhahub.skill.security-verdicts.v1",
      items: [
        {
          ok: true,
          decision: "pass",
          reasons: [],
          requestedSlug: "agentreceipt",
          slug: "agentreceipt",
          requestedVersion: "1.2.3",
          version: "1.2.3",
          security: { status: "clean", passed: true },
        },
      ],
    };

    await expect(
      fetchSakhaHubSkillSecurityVerdicts({
        items: [{ slug: "agentreceipt", version: "1.2.3" }],
        fetchImpl: async (input, init) => {
          requestedUrl = input instanceof Request ? input.url : String(input);
          requestedInit = init;
          return new Response(JSON.stringify(envelope), {
            status: 200,
            headers: { "content-type": "application/json" },
          });
        },
      }),
    ).resolves.toEqual(envelope);

    const url = new URL(requestedUrl);
    expect(url.pathname).toBe("/api/v1/skills/-/security-verdicts");
    expect(requestedInit?.method).toBe("POST");
    expect(requestedInit?.headers).toMatchObject({ "Content-Type": "application/json" });
    expect(requestedInit?.body).toBe(
      JSON.stringify({ items: [{ slug: "agentreceipt", version: "1.2.3" }] }),
    );
  });

  it("can post bulk skill security verdict requests without resolved auth", async () => {
    process.env.SAKHA_SAKHAHUB_TOKEN = "env-token-123";
    let requestedInit: RequestInit | undefined;
    const envelope = {
      schema: "sakhahub.skill.security-verdicts.v1",
      items: [],
    };

    await expect(
      fetchSakhaHubSkillSecurityVerdicts({
        items: [{ slug: "agentreceipt", version: "1.2.3" }],
        skipAuth: true,
        fetchImpl: async (_input, init) => {
          requestedInit = init;
          return new Response(JSON.stringify(envelope), {
            status: 200,
            headers: { "content-type": "application/json" },
          });
        },
      }),
    ).resolves.toEqual(envelope);

    expect(new Headers(requestedInit?.headers).get("Authorization")).toBeNull();
  });

  it("returns failed skill verification reports with missing card reasons", async () => {
    const envelope = {
      schema: "sakhahub.skill.verify.v1",
      ok: false,
      decision: "fail",
      reasons: ["card.missing"],
      skill: { slug: "agentreceipt" },
      publisher: null,
      version: { version: "1.2.3" },
      card: { available: false },
      artifact: null,
      provenance: null,
      security: { status: "clean" },
      signature: { status: "unsigned" },
    };

    await expect(
      fetchSakhaHubSkillVerification({
        slug: "agentreceipt",
        fetchImpl: async () =>
          new Response(JSON.stringify(envelope), {
            status: 200,
            headers: { "content-type": "application/json" },
          }),
      }),
    ).resolves.toEqual(envelope);
  });

  it("fetches generated Skill Card markdown and applies tag queries", async () => {
    let requestedUrl = "";

    await expect(
      fetchSakhaHubSkillCard({
        slug: "agentreceipt",
        tag: "latest",
        fetchImpl: async (input) => {
          requestedUrl = input instanceof Request ? input.url : String(input);
          return new Response("# Agent Receipt\n\nVerified by SakhaHub.\n", {
            status: 200,
            headers: { "content-type": "text/markdown; charset=utf-8" },
          });
        },
      }),
    ).resolves.toBe("# Agent Receipt\n\nVerified by SakhaHub.\n");

    const url = new URL(requestedUrl);
    expect(url.pathname).toBe("/api/v1/skills/agentreceipt/card");
    expect(url.searchParams.get("tag")).toBe("latest");
    expect(url.searchParams.has("version")).toBe(false);
  });

  it("clamps oversized SakhaHub request timeouts before scheduling", async () => {
    const setTimeoutSpy = vi.spyOn(globalThis, "setTimeout");
    try {
      await expect(
        fetchSakhaHubSkillCard({
          slug: "agentreceipt",
          timeoutMs: Number.MAX_SAFE_INTEGER,
          fetchImpl: async () =>
            new Response("# Agent Receipt\n", {
              status: 200,
              headers: { "content-type": "text/markdown; charset=utf-8" },
            }),
        }),
      ).resolves.toBe("# Agent Receipt\n");

      expect(setTimeoutSpy).toHaveBeenCalledWith(expect.any(Function), MAX_TIMER_TIMEOUT_MS);
    } finally {
      setTimeoutSpy.mockRestore();
    }
  });

  it("fetches generated Skill Card markdown from an exact verified card URL", async () => {
    let requestedUrl = "";

    await expect(
      fetchSakhaHubSkillCard({
        url: "https://cards.example.test/generated/agentreceipt.md",
        baseUrl: "https://sakhahub.ai",
        fetchImpl: async (input) => {
          requestedUrl = input instanceof Request ? input.url : String(input);
          return new Response("# Agent Receipt\n", {
            status: 200,
            headers: { "content-type": "text/markdown; charset=utf-8" },
          });
        },
      }),
    ).resolves.toBe("# Agent Receipt\n");

    expect(requestedUrl).toBe("https://cards.example.test/generated/agentreceipt.md");
  });

  it("wraps non-200 skill card responses", async () => {
    await expect(
      fetchSakhaHubSkillCard({
        slug: "agentreceipt",
        fetchImpl: async () => new Response("card missing", { status: 404 }),
      }),
    ).rejects.toThrow("SakhaHub /api/v1/skills/agentreceipt/card failed (404): card missing");
  });

  it("rejects oversized generated Skill Card markdown", async () => {
    await expect(
      fetchSakhaHubSkillCard({
        slug: "agentreceipt",
        fetchImpl: async () => new Response("x".repeat(256 * 1024 + 1)),
      }),
    ).rejects.toThrow(
      "SakhaHub skill card for agentreceipt exceeded 262144 bytes (262145 bytes received)",
    );
  });

  it("wraps non-200 skill verification responses", async () => {
    await expect(
      fetchSakhaHubSkillVerification({
        slug: "agentreceipt",
        fetchImpl: async () => new Response("not found", { status: 404 }),
      }),
    ).rejects.toThrow("SakhaHub /api/v1/skills/agentreceipt/verify failed (404): not found");
  });

  it("fetches typed package artifact resolver reports", async () => {
    let requestedUrl = "";
    await expect(
      fetchSakhaHubPackageArtifact({
        name: "@sakha/diagnostics-otel",
        version: "2026.3.22",
        fetchImpl: async (input) => {
          requestedUrl = input instanceof Request ? input.url : String(input);
          return new Response(
            JSON.stringify({
              artifact: {
                source: "sakhahub",
                artifactKind: "npm-pack",
                packageName: "@sakha/diagnostics-otel",
                version: "2026.3.22",
                downloadUrl: "https://sakhahub.ai/api/v1/sakhapacks/abc",
                npmIntegrity: "sha512-demo",
                npmShasum: "abc",
              },
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        },
      }),
    ).resolves.toEqual({
      artifact: {
        source: "sakhahub",
        artifactKind: "npm-pack",
        packageName: "@sakha/diagnostics-otel",
        version: "2026.3.22",
        downloadUrl: "https://sakhahub.ai/api/v1/sakhapacks/abc",
        npmIntegrity: "sha512-demo",
        npmShasum: "abc",
      },
    });
    expect(new URL(requestedUrl).pathname).toBe(
      "/api/v1/packages/%40sakha%2Fdiagnostics-otel/versions/2026.3.22/artifact",
    );
  });

  it("fetches typed package security reports", async () => {
    let requestedUrl = "";
    await expect(
      fetchSakhaHubPackageSecurity({
        name: "@sakha/diagnostics-otel",
        version: "2026.3.22",
        fetchImpl: async (input) => {
          requestedUrl = input instanceof Request ? input.url : String(input);
          return new Response(
            JSON.stringify({
              package: {
                name: "@sakha/diagnostics-otel",
                displayName: "Diagnostics",
                family: "code-plugin",
              },
              release: {
                releaseId: "rel_demo",
                version: "2026.3.22",
              },
              trust: {
                scanStatus: "clean",
                moderationState: null,
                blockedFromDownload: false,
                reasons: [],
                pending: false,
                stale: true,
              },
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        },
      }),
    ).resolves.toEqual({
      package: {
        name: "@sakha/diagnostics-otel",
        displayName: "Diagnostics",
        family: "code-plugin",
      },
      release: {
        id: "rel_demo",
        version: "2026.3.22",
      },
      trust: {
        scanStatus: "clean",
        moderationState: null,
        blockedFromDownload: false,
        reasons: [],
        pending: false,
        stale: true,
      },
    });
    expect(new URL(requestedUrl).pathname).toBe(
      "/api/v1/packages/%40sakha%2Fdiagnostics-otel/versions/2026.3.22/security",
    );
  });

  it("rejects malformed package security reports", async () => {
    await expect(
      fetchSakhaHubPackageSecurity({
        name: "@sakha/diagnostics-otel",
        version: "2026.3.22",
        fetchImpl: async () =>
          new Response(
            JSON.stringify({
              trust: {
                scanStatus: "clean",
                moderationState: null,
                blockedFromDownload: false,
                reasons: "clean",
                pending: false,
                stale: false,
              },
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          ),
      }),
    ).rejects.toThrow("expected reasons to be a string array");
  });

  it("downloads package archives to sanitized temp paths and cleans them up", async () => {
    const archive = await downloadSakhaHubPackageArchive({
      name: "@hyf/zai-external-alpha",
      version: "0.0.1",
      fetchImpl: async () =>
        new Response(new Uint8Array([1, 2, 3]), {
          status: 200,
          headers: { "content-type": "application/zip" },
        }),
    });

    try {
      expect(path.basename(archive.archivePath)).toBe("zai-external-alpha.zip");
      expect(archive.archivePath.includes("@hyf")).toBe(false);
      await expect(fs.readFile(archive.archivePath)).resolves.toEqual(Buffer.from([1, 2, 3]));
    } finally {
      const archiveDir = path.dirname(archive.archivePath);
      await archive.cleanup();
      await expectPathMissing(archiveDir);
    }
  });

  it("downloads SakhaPack package artifacts from the version route and verifies response headers", async () => {
    const bytes = new Uint8Array([7, 8, 9]);
    const sha256Hex = createHash("sha256").update(bytes).digest("hex");
    const sha1Hex = createHash("sha1").update(bytes).digest("hex");
    let requestedUrl = "";
    const archive = await downloadSakhaHubPackageArchive({
      name: "demo",
      version: "1.2.3",
      artifact: "sakhapack",
      fetchImpl: async (input) => {
        requestedUrl = input instanceof Request ? input.url : String(input);
        return new Response(bytes, {
          status: 200,
          headers: {
            "content-type": "application/octet-stream",
            "X-SakhaHub-Artifact-Sha256": sha256Hex,
          },
        });
      },
    });

    try {
      expect(new URL(requestedUrl).pathname).toBe(
        "/api/v1/packages/demo/versions/1.2.3/artifact/download",
      );
      expect(path.basename(archive.archivePath)).toBe("demo-1.2.3.tgz");
      expect(archive.artifact).toBe("sakhapack");
      expect(archive.sha256Hex).toBe(sha256Hex);
      expect(archive.sakhapackHeaderSha256).toBe(sha256Hex);
      expect(archive.npmIntegrity).toMatch(/^sha512-/);
      expect(archive.npmShasum).toBe(sha1Hex);
      await expect(fs.readFile(archive.archivePath)).resolves.toEqual(Buffer.from(bytes));
    } finally {
      const archiveDir = path.dirname(archive.archivePath);
      await archive.cleanup();
      await expectPathMissing(archiveDir);
    }
  });

  it("rejects SakhaPack package artifacts when the declared digest does not match the bytes", async () => {
    await expect(
      downloadSakhaHubPackageArchive({
        name: "demo",
        version: "1.2.3",
        artifact: "sakhapack",
        fetchImpl: async () =>
          new Response(new Uint8Array([7, 8, 9]), {
            status: 200,
            headers: {
              "content-type": "application/octet-stream",
              "X-SakhaHub-Artifact-Sha256": "0".repeat(64),
            },
          }),
      }),
    ).rejects.toThrow(/declared sha256/);
  });

  it("annotates 429 errors with the reset hint and a sign-in hint when unauthenticated", async () => {
    process.env.SAKHA_SAKHAHUB_CONFIG_PATH = path.join(os.tmpdir(), "sakha-no-sakhahub-config");
    await expect(
      searchSakhaHubSkills({
        query: "calendar",
        fetchImpl: async () =>
          new Response("Rate limit exceeded", {
            status: 429,
            headers: {
              "RateLimit-Limit": "30",
              "RateLimit-Remaining": "0",
              "RateLimit-Reset": "42",
            },
          }),
      }),
    ).rejects.toThrow(/Rate limit exceeded \(resets in 42s\) Sign in for higher rate limits\.$/);
  });

  it("degrades gracefully on 429 when the response carries no rate-limit headers", async () => {
    process.env.SAKHA_SAKHAHUB_CONFIG_PATH = path.join(os.tmpdir(), "sakha-no-sakhahub-config");
    await expect(
      searchSakhaHubSkills({
        query: "calendar",
        fetchImpl: async () => new Response("Rate limit exceeded", { status: 429 }),
      }),
    ).rejects.toThrow(/Rate limit exceeded Sign in for higher rate limits\.$/);
  });

  it("wraps malformed successful SakhaHub JSON responses", async () => {
    await expect(
      searchSakhaHubSkills({
        query: "calendar",
        fetchImpl: async () =>
          new Response("{not json", {
            status: 200,
            headers: { "content-type": "application/json" },
          }),
      }),
    ).rejects.toThrow("SakhaHub /api/v1/search returned malformed JSON");
  });

  it("times out and cancels stalled successful SakhaHub JSON bodies", async () => {
    const stalled = createStalledBodyResponse({
      firstChunk: new TextEncoder().encode('{"results":['),
      headers: { "content-type": "application/json" },
    });

    await expect(
      searchSakhaHubSkills({
        query: "calendar",
        timeoutMs: 5,
        fetchImpl: async () => stalled.response,
      }),
    ).rejects.toThrow(/SakhaHub \/api\/v1\/search response stalled after 5ms/);
    expect(stalled.cancel).toHaveBeenCalledTimes(1);
    expect(stalled.cancel.mock.calls[0]?.[0]).toBeInstanceOf(Error);
  });

  it("times out and cancels stalled SakhaHub error bodies", async () => {
    const stalled = createStalledBodyResponse({
      firstChunk: new TextEncoder().encode("partial error"),
      headers: { "content-type": "text/plain" },
      status: 500,
      statusText: "Server Error",
    });

    await expect(
      searchSakhaHubSkills({
        query: "calendar",
        timeoutMs: 5,
        fetchImpl: async () => stalled.response,
      }),
    ).rejects.toThrow("SakhaHub /api/v1/search failed (500): Server Error");
    expect(stalled.cancel).toHaveBeenCalledTimes(1);
    expect(stalled.cancel.mock.calls[0]?.[0]).toBeInstanceOf(Error);
  });

  it("bounds oversized successful SakhaHub JSON responses and cancels the stream", async () => {
    const cancel = vi.fn();
    const chunk = new Uint8Array(512 * 1024).fill("x".charCodeAt(0));
    const overshootChunks = 34; // 34 * 512 KiB = 17 MiB > 16 MiB cap
    let emitted = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (emitted >= overshootChunks) {
          controller.close();
          return;
        }
        emitted += 1;
        controller.enqueue(chunk);
      },
      cancel() {
        cancel();
      },
    });

    await expect(
      searchSakhaHubSkills({
        query: "calendar",
        fetchImpl: async () =>
          new Response(body, {
            status: 200,
            headers: { "content-type": "application/json" },
          }),
      }),
    ).rejects.toThrow(/SakhaHub \/api\/v1\/search response exceeded 16777216 bytes/);
    // The reader is cancelled at the cap so the oversized stream releases its
    // socket/buffer instead of being drained into memory.
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it("bounds oversized SakhaHub error bodies to a short collapsed snippet", async () => {
    const oversized = "boom ".repeat(64 * 1024); // ~320 KiB error body
    let error: unknown;
    try {
      await searchSakhaHubSkills({
        query: "calendar",
        fetchImpl: async () => new Response(oversized, { status: 500 }),
      });
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(Error);
    const message = (error as Error).message;
    expect(message.startsWith("SakhaHub /api/v1/search failed (500): ")).toBe(true);
    expect(message.endsWith("…")).toBe(true);
    // prefix + 400-char snippet + "…" stays far below the raw ~320 KiB body.
    expect(message.length).toBeLessThanOrEqual(500);
  });

  it("bounds oversized SakhaHub install-resolution JSON responses and cancels the stream", async () => {
    const cancel = vi.fn();
    const chunk = new Uint8Array(512 * 1024).fill("x".charCodeAt(0));
    const overshootChunks = 34; // 34 * 512 KiB = 17 MiB > 16 MiB cap
    let emitted = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (emitted >= overshootChunks) {
          controller.close();
          return;
        }
        emitted += 1;
        controller.enqueue(chunk);
      },
      cancel() {
        cancel();
      },
    });

    await expect(
      fetchSakhaHubSkillInstallResolution({
        slug: "weather",
        fetchImpl: async () =>
          new Response(body, {
            status: 200,
            headers: { "content-type": "application/json" },
          }),
      }),
    ).rejects.toThrow(
      /SakhaHub \/api\/v1\/skills\/weather\/install response exceeded 16777216 bytes/,
    );
    // Same bounded reader covers the sibling install-resolution JSON path so a
    // hostile install response cannot exhaust memory either.
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it("annotates 429 errors with the reset hint but no sign-in hint when authenticated", async () => {
    process.env.SAKHA_SAKHAHUB_TOKEN = "env-token-123";
    await expect(
      searchSakhaHubSkills({
        query: "calendar",
        fetchImpl: async () =>
          new Response("Rate limit exceeded", {
            status: 429,
            headers: {
              "RateLimit-Limit": "180",
              "RateLimit-Remaining": "0",
              "RateLimit-Reset": "10",
            },
          }),
      }),
    ).rejects.toThrow(/Rate limit exceeded \(resets in 10s\)$/);
  });

  it("skips the reset suffix on 429 when Retry-After is an HTTP-date", async () => {
    process.env.SAKHA_SAKHAHUB_TOKEN = "env-token-123";
    await expect(
      searchSakhaHubSkills({
        query: "calendar",
        fetchImpl: async () =>
          new Response("Rate limit exceeded", {
            status: 429,
            headers: { "Retry-After": "Wed, 21 Oct 2026 07:28:00 GMT" },
          }),
      }),
    ).rejects.toThrow(/Rate limit exceeded$/);
  });

  it("times out and cancels stalled skill archive body reads", async () => {
    const stalled = createStalledBodyResponse({
      firstChunk: new Uint8Array([4]),
      headers: { "content-type": "application/zip" },
    });

    await expect(
      downloadSakhaHubSkillArchive({
        slug: "agentreceipt",
        version: "1.0.0",
        timeoutMs: 5,
        fetchImpl: async () => stalled.response,
      }),
    ).rejects.toThrow(/skill archive download for agentreceipt body stalled after 5ms/i);
    expect(stalled.cancel).toHaveBeenCalledTimes(1);
    expect(stalled.cancel.mock.calls[0]?.[0]).toBeInstanceOf(Error);
  });

  it("times out and cancels stalled package archive body reads", async () => {
    const stalled = createStalledBodyResponse({
      firstChunk: new Uint8Array([1]),
      headers: { "content-type": "application/zip" },
    });

    await expect(
      downloadSakhaHubPackageArchive({
        name: "@hyf/zai-external-alpha",
        version: "0.0.1",
        timeoutMs: 5,
        fetchImpl: async () => stalled.response,
      }),
    ).rejects.toThrow(
      /package archive download for @hyf\/zai-external-alpha body stalled after 5ms/i,
    );
    expect(stalled.cancel).toHaveBeenCalledTimes(1);
    expect(stalled.cancel.mock.calls[0]?.[0]).toBeInstanceOf(Error);
  });

  it("times out and cancels stalled SakhaPack artifact body reads", async () => {
    const stalled = createStalledBodyResponse({
      firstChunk: new Uint8Array([7]),
      headers: { "content-type": "application/octet-stream" },
    });

    await expect(
      downloadSakhaHubPackageArchive({
        name: "demo",
        version: "1.2.3",
        artifact: "sakhapack",
        timeoutMs: 5,
        fetchImpl: async () => stalled.response,
      }),
    ).rejects.toThrow(/SakhaPack download for demo@1.2.3 body stalled after 5ms/i);
    expect(stalled.cancel).toHaveBeenCalledTimes(1);
    expect(stalled.cancel.mock.calls[0]?.[0]).toBeInstanceOf(Error);
  });

  it("downloads skill archives to sanitized temp paths and cleans them up", async () => {
    const archive = await downloadSakhaHubSkillArchive({
      slug: "agentreceipt",
      version: "1.0.0",
      fetchImpl: async () =>
        new Response(new Uint8Array([4, 5, 6]), {
          status: 200,
          headers: { "content-type": "application/zip" },
        }),
    });

    try {
      expect(path.basename(archive.archivePath)).toBe("agentreceipt.zip");
      await expect(fs.readFile(archive.archivePath)).resolves.toEqual(Buffer.from([4, 5, 6]));
    } finally {
      const archiveDir = path.dirname(archive.archivePath);
      await archive.cleanup();
      await expectPathMissing(archiveDir);
    }
  });

  it("sends owner-qualified skill archive downloads as slug plus ownerHandle", async () => {
    let requestedUrl = "";
    const archive = await downloadSakhaHubSkillArchive({
      slug: "weather",
      ownerHandle: "demo-owner",
      version: "1.0.0",
      fetchImpl: async (input) => {
        requestedUrl = input instanceof Request ? input.url : String(input);
        return new Response(new Uint8Array([7, 8, 9]), {
          status: 200,
          headers: { "content-type": "application/zip" },
        });
      },
    });

    try {
      const url = new URL(requestedUrl);
      expect(url.pathname).toBe("/api/v1/download");
      expect(url.searchParams.get("slug")).toBe("weather");
      expect(url.searchParams.get("ownerHandle")).toBe("demo-owner");
      expect(url.searchParams.get("version")).toBe("1.0.0");
    } finally {
      await archive.cleanup();
    }
  });

  it("does not send ambient SakhaHub auth tokens to off-registry resolver archive URLs", async () => {
    process.env.SAKHA_SAKHAHUB_TOKEN = "env-token-123";
    let requestedUrl = "";
    let requestedInit: RequestInit | undefined;

    const archive = await downloadSakhaHubSkillArchiveUrl({
      baseUrl: "https://sakhahub.ai",
      url: "https://codeload.github.com/NVIDIA/skills/zip/abcdef",
      fetchImpl: async (input, init) => {
        requestedUrl = input instanceof Request ? input.url : String(input);
        requestedInit = init;
        return new Response(new Uint8Array([7, 8, 9]), {
          status: 200,
          headers: { "content-type": "application/zip" },
        });
      },
    });

    try {
      expect(requestedUrl).toBe("https://codeload.github.com/NVIDIA/skills/zip/abcdef");
      expect(new Headers(requestedInit?.headers).get("Authorization")).toBeNull();
      await expect(fs.readFile(archive.archivePath)).resolves.toEqual(Buffer.from([7, 8, 9]));
    } finally {
      const archiveDir = path.dirname(archive.archivePath);
      await archive.cleanup();
      await expectPathMissing(archiveDir);
    }
  });
});
