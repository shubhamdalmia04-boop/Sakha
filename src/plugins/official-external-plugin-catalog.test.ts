import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import officialExternalPluginCatalog from "../../scripts/lib/official-external-plugin-catalog.json" with { type: "json" };
import { closeSakhaStateDatabaseForTest } from "../state/sakha-state-db.js";
import { createSqliteHostedOfficialExternalPluginCatalogSnapshotStore } from "./official-external-plugin-catalog-snapshot-store.js";
import {
  type OfficialExternalPluginCatalogEntry,
  type OfficialExternalPluginCatalogProfileConfig,
  DEFAULT_OFFICIAL_EXTERNAL_PLUGIN_CATALOG_FEED_PROFILE,
  DEFAULT_OFFICIAL_EXTERNAL_PLUGIN_CATALOG_FEED_URL,
  DEFAULT_OFFICIAL_EXTERNAL_PLUGIN_CATALOG_NPM_SOURCE_REF,
  DEFAULT_OFFICIAL_EXTERNAL_PLUGIN_CATALOG_SAKHAHUB_SOURCE_REF,
  createInMemoryHostedOfficialExternalPluginCatalogSnapshotStore,
  getOfficialExternalPluginCatalogEntry,
  isOfficialExternalPluginCatalogFeed,
  filterOfficialExternalPluginCatalogEntriesBySourceRefs,
  listOfficialExternalPluginCatalogEntries,
  loadConfiguredHostedOfficialExternalPluginCatalogEntries,
  loadHostedOfficialExternalPluginCatalogEntries,
  parseOfficialExternalPluginCatalogEntries,
  resolveOfficialExternalProviderContractPluginIds,
  resolveOfficialExternalProviderPluginIds,
  resolveOfficialExternalProviderPluginIdsForEnv,
  resolveOfficialExternalWebProviderContractPluginIdsForEnv,
  resolveOfficialExternalPluginId,
  resolveOfficialExternalPluginInstall,
  resolveOfficialExternalPluginCatalogProfileConfigFromConfig,
  validateOfficialExternalPluginCatalogEntrySourceRefs,
} from "./official-external-plugin-catalog.js";

function expectCatalogEntry(id: string): OfficialExternalPluginCatalogEntry {
  const entry = getOfficialExternalPluginCatalogEntry(id);
  if (entry === undefined) {
    throw new Error(`Expected external plugin catalog entry for ${id}`);
  }
  return entry;
}

function expectRequestUrl(input: RequestInfo | URL): string {
  return typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
}

// Hardened fork ships with zero default marketplace feeds/sources (see
// official-external-plugin-catalog.ts DEFAULT_OFFICIAL_EXTERNAL_PLUGIN_CATALOG_PROFILE_CONFIG).
// Tests that exercise the hosted-feed-loading machinery still need a feed/source registered, so
// they opt in explicitly here rather than relying on the removed implicit default.
const TEST_DEFAULT_HOSTED_CATALOG_CONFIG: OfficialExternalPluginCatalogProfileConfig = {
  feeds: {
    [DEFAULT_OFFICIAL_EXTERNAL_PLUGIN_CATALOG_FEED_PROFILE]: {
      url: DEFAULT_OFFICIAL_EXTERNAL_PLUGIN_CATALOG_FEED_URL,
    },
  },
  sources: {
    [DEFAULT_OFFICIAL_EXTERNAL_PLUGIN_CATALOG_SAKHAHUB_SOURCE_REF]: {
      type: "sakhahub",
      baseUrl: "https://sakhahub.ai",
    },
    [DEFAULT_OFFICIAL_EXTERNAL_PLUGIN_CATALOG_NPM_SOURCE_REF]: {
      type: "npm",
      registry: "https://registry.npmjs.org/",
    },
  },
};

describe("official external plugin catalog", () => {
  it("keeps hosted fetch guard loading lazy for bundled catalog import paths", () => {
    const source = readFileSync(
      new URL("./official-external-plugin-catalog.ts", import.meta.url),
      "utf8",
    );

    expect(source).not.toMatch(/from ["']\.\.\/infra\/net\/fetch-guard\.js["']/);
    expect(source).toContain('await import("../infra/net/fetch-guard.js")');
  });

  it("ships the official plugin catalog as a feed-shaped bundled fallback", () => {
    expect(isOfficialExternalPluginCatalogFeed(officialExternalPluginCatalog)).toBe(true);
    expect(officialExternalPluginCatalog).toMatchObject({
      schemaVersion: 1,
      id: "sakha-official-external-plugins",
      sequence: 1,
    });
    expect(officialExternalPluginCatalog.entries.length).toBeGreaterThan(0);
  });

  it("does not allow malformed feed wrappers to count as feed documents", () => {
    expect(
      isOfficialExternalPluginCatalogFeed({
        schemaVersion: 1,
        id: " ",
        generatedAt: "2026-06-22T00:00:00.000Z",
        sequence: 1,
        entries: [],
      }),
    ).toBe(false);
    expect(
      isOfficialExternalPluginCatalogFeed({
        schemaVersion: 2,
        id: "sakha-official-external-plugins",
        generatedAt: "2026-06-22T00:00:00.000Z",
        sequence: 1,
        entries: [],
      }),
    ).toBe(true);
    expect(
      isOfficialExternalPluginCatalogFeed({
        schemaVersion: 3,
        id: "sakha-official-external-plugins",
        generatedAt: "2026-06-22T00:00:00.000Z",
        sequence: 1,
        entries: [],
      }),
    ).toBe(false);
  });

  it("accepts the live SakhaHub feed schema version", () => {
    expect(
      isOfficialExternalPluginCatalogFeed({
        schemaVersion: 2,
        id: "sakhahub-official",
        generatedAt: "2026-06-25T01:19:39.629Z",
        sequence: 11,
        entries: [],
      }),
    ).toBe(true);
  });

  it("accepts live SakhaHub marketplace entries with trusted install candidates", () => {
    const [entry] = parseOfficialExternalPluginCatalogEntries({
      schemaVersion: 2,
      id: "sakhahub-official",
      generatedAt: "2026-06-25T01:19:39.629Z",
      sequence: 11,
      entries: [
        {
          type: "plugin",
          id: "@expediagroup/expedia-sakha",
          title: "Expedia Travel",
          version: "1.0.4",
          state: "available",
          publisher: {
            id: "expediagroup",
            trust: "official",
          },
          install: {
            candidates: [
              {
                sourceRef: "public-sakhahub",
                package: "@expediagroup/expedia-sakha",
                version: "1.0.4",
                integrity:
                  "sha256:b355dda04403becaab8bbab069fd1e7b0578262e7459e598cc5b19615b5bdab9",
              },
            ],
          },
        },
      ],
    });

    if (entry === undefined) {
      throw new Error("Expected hosted SakhaHub feed entry to parse");
    }

    expect(entry).toMatchObject({
      id: "@expediagroup/expedia-sakha",
      title: "Expedia Travel",
      version: "1.0.4",
    });
    expect(resolveOfficialExternalPluginId(entry)).toBe("@expediagroup/expedia-sakha");
    expect(
      resolveOfficialExternalPluginInstall(entry, {
        catalogConfig: TEST_DEFAULT_HOSTED_CATALOG_CONFIG,
      }),
    ).toEqual({
      sakhahubSpec: "sakhahub:@expediagroup/expedia-sakha@1.0.4",
      defaultChoice: "sakhahub",
      expectedIntegrity: "sha256-s1XdoEQDvsqri7qwaf0eewV4Ji50WeWYzFsZYVtb2rk=",
    });
  });

  it("does not synthesize trusted installs for unavailable or untrusted hosted entries", () => {
    const entries = parseOfficialExternalPluginCatalogEntries({
      schemaVersion: 2,
      id: "sakhahub-official",
      generatedAt: "2026-06-25T01:19:39.629Z",
      sequence: 11,
      entries: [
        {
          type: "plugin",
          id: "@example/unavailable",
          title: "Unavailable",
          version: "1.0.0",
          state: "disabled",
          publisher: { id: "example", trust: "official" },
          install: {
            candidates: [
              {
                sourceRef: "public-sakhahub",
                package: "@example/unavailable",
                version: "1.0.0",
              },
            ],
          },
        },
        {
          type: "plugin",
          id: "@example/community",
          title: "Community",
          version: "1.0.0",
          state: "available",
          publisher: { id: "example", trust: "community" },
          install: {
            candidates: [
              {
                sourceRef: "public-sakhahub",
                package: "@example/community",
                version: "1.0.0",
              },
            ],
          },
        },
        {
          type: "plugin",
          id: "@example/missing-state",
          title: "Missing State",
          version: "1.0.0",
          publisher: { id: "example", trust: "official" },
          install: {
            candidates: [
              {
                sourceRef: "public-sakhahub",
                package: "@example/missing-state",
                version: "1.0.0",
              },
            ],
          },
        },
        {
          type: "plugin",
          id: "@example/missing-trust",
          title: "Missing Trust",
          version: "1.0.0",
          state: "available",
          publisher: { id: "example" },
          install: {
            candidates: [
              {
                sourceRef: "public-sakhahub",
                package: "@example/missing-trust",
                version: "1.0.0",
              },
            ],
          },
        },
        {
          type: "plugin",
          id: "@example/missing-publisher",
          title: "Missing Publisher",
          version: "1.0.0",
          state: "available",
          install: {
            candidates: [
              {
                sourceRef: "public-sakhahub",
                package: "@example/missing-publisher",
                version: "1.0.0",
              },
            ],
          },
        },
        {
          type: "plugin",
          id: "@example/private-source",
          title: "Private Source",
          version: "1.0.0",
          state: "available",
          publisher: { id: "example", trust: "official" },
          install: {
            candidates: [
              {
                sourceRef: "private-feed",
                package: "@example/private-source",
                version: "1.0.0",
              },
            ],
          },
        },
      ],
    });

    expect(entries).toHaveLength(6);
    for (const entry of entries) {
      expect(resolveOfficialExternalPluginId(entry)).toBe(entry.id);
      expect(resolveOfficialExternalPluginInstall(entry)).toBeNull();
    }
  });

  it("keeps unsupported versioned feed wrappers out of legacy catalog parsing", () => {
    expect(
      parseOfficialExternalPluginCatalogEntries({
        schemaVersion: 3,
        id: "future-feed",
        generatedAt: "2026-06-22T00:00:00.000Z",
        sequence: 1,
        entries: [{ name: "should-not-load" }],
      }),
    ).toEqual([]);
    expect(
      parseOfficialExternalPluginCatalogEntries({
        entries: [{ name: "legacy-catalog-entry" }],
      }),
    ).toEqual([{ name: "legacy-catalog-entry" }]);
  });

  it("loads a hosted feed with conditional headers and checksum metadata", async () => {
    const body = JSON.stringify({
      schemaVersion: 1,
      id: "sakha-official-external-plugins",
      generatedAt: "2026-06-22T00:00:00.000Z",
      sequence: 2,
      entries: [
        {
          name: "@sakha/hosted-proof",
          kind: "plugin",
          sakha: {
            plugin: { id: "hosted-proof", label: "Hosted Proof" },
            install: { npmSpec: "@sakha/hosted-proof", defaultChoice: "npm" },
          },
        },
      ],
    });
    const fetchImpl = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      expect(headers.get("if-none-match")).toBe('"old"');
      expect(headers.get("if-modified-since")).toBe("Mon, 22 Jun 2026 00:00:00 GMT");
      return new Response(body, {
        status: 200,
        headers: {
          etag: '"next"',
          "last-modified": "Mon, 22 Jun 2026 01:00:00 GMT",
          "content-length": String(new TextEncoder().encode(body).byteLength),
        },
      });
    });

    const result = await loadHostedOfficialExternalPluginCatalogEntries({
      catalogConfig: TEST_DEFAULT_HOSTED_CATALOG_CONFIG,
      fetchImpl,
      ifNoneMatch: '"old"',
      ifModifiedSince: "Mon, 22 Jun 2026 00:00:00 GMT",
      snapshotStore: null,
    });

    expect(result.source).toBe("hosted");
    expect(result.entries.map((entry) => entry.name)).toEqual(["@sakha/hosted-proof"]);
    if (result.source === "hosted") {
      expect(result.feed.sequence).toBe(2);
      expect(result.metadata).toMatchObject({
        status: 200,
        etag: '"next"',
        lastModified: "Mon, 22 Jun 2026 01:00:00 GMT",
      });
      expect(result.metadata.checksum).toMatch(/^sha256:[0-9a-f]{64}$/);
    }
  });

  it("keeps live SakhaHub metadata-only entries after hosted feed loading", async () => {
    const body = JSON.stringify({
      schemaVersion: 2,
      id: "sakhahub-official",
      generatedAt: "2026-06-25T01:19:39.629Z",
      sequence: 11,
      entries: [
        {
          type: "plugin",
          id: "@expediagroup/expedia-sakha",
          title: "Expedia Travel",
          version: "1.0.4",
          state: "available",
          publisher: {
            id: "expediagroup",
            trust: "official",
          },
          install: {
            candidates: [
              {
                sourceRef: "public-sakhahub",
                package: "@expediagroup/expedia-sakha",
                version: "1.0.4",
                integrity:
                  "sha256:b355dda04403becaab8bbab069fd1e7b0578262e7459e598cc5b19615b5bdab9",
              },
            ],
          },
        },
      ],
    });

    const result = await loadHostedOfficialExternalPluginCatalogEntries({
      catalogConfig: TEST_DEFAULT_HOSTED_CATALOG_CONFIG,
      fetchImpl: vi.fn(
        async () =>
          new Response(body, {
            status: 200,
            headers: {
              "content-length": String(new TextEncoder().encode(body).byteLength),
            },
          }),
      ),
    });

    expect(result.source).toBe("hosted");
    expect(result.entries).toHaveLength(1);
    expect(result.entries[0]).toMatchObject({
      id: "@expediagroup/expedia-sakha",
      title: "Expedia Travel",
      version: "1.0.4",
    });
  });

  it("uses the default local feed profile for hosted catalog loading", async () => {
    const body = JSON.stringify({
      schemaVersion: 1,
      id: "sakha-official-external-plugins",
      generatedAt: "2026-06-22T00:00:00.000Z",
      sequence: 8,
      entries: [
        {
          name: "@sakha/default-profile-proof",
          kind: "plugin",
          sakha: { plugin: { id: "default-profile-proof" } },
        },
      ],
    });
    const fetchImpl = vi.fn(async (url: RequestInfo | URL) => {
      expect(expectRequestUrl(url)).toBe(DEFAULT_OFFICIAL_EXTERNAL_PLUGIN_CATALOG_FEED_URL);
      return new Response(body, { status: 200 });
    });

    const result = await loadHostedOfficialExternalPluginCatalogEntries({
      feedProfile: "sakhahub-public",
      catalogConfig: {
        feeds: TEST_DEFAULT_HOSTED_CATALOG_CONFIG.feeds,
        sources: { "acme-npm": { type: "npm", registry: "https://packages.acme.example/npm/" } },
      },
      fetchImpl,
      snapshotStore: null,
    });

    expect(result.source).toBe("hosted");
    expect(result.entries.map((entry) => entry.name)).toEqual(["@sakha/default-profile-proof"]);
  });

  it("accepts the live SakhaHub feed source ref by default", async () => {
    const body = JSON.stringify({
      schemaVersion: 2,
      id: "sakhahub-official",
      generatedAt: "2026-06-23T09:38:53.000Z",
      sequence: 4,
      entries: [
        {
          type: "plugin",
          id: "@sakha/live-feed-proof",
          title: "Live Feed Proof",
          version: "1.0.0",
          state: "available",
          publisher: { id: "sakha", trust: "official" },
          install: {
            candidates: [
              {
                sourceRef: "public-sakhahub",
                package: "@sakha/live-feed-proof",
                version: "1.0.0",
                integrity:
                  "sha256:b355dda04403becaab8bbab069fd1e7b0578262e7459e598cc5b19615b5bdab9",
              },
            ],
          },
        },
      ],
    });

    const result = await loadHostedOfficialExternalPluginCatalogEntries({
      catalogConfig: TEST_DEFAULT_HOSTED_CATALOG_CONFIG,
      fetchImpl: vi.fn(async (url: RequestInfo | URL) => {
        expect(expectRequestUrl(url)).toBe(DEFAULT_OFFICIAL_EXTERNAL_PLUGIN_CATALOG_FEED_URL);
        return new Response(body, { status: 200 });
      }),
      snapshotStore: null,
    });

    expect(result.source).toBe("hosted");
    expect(result.entries.map((entry) => entry.id)).toEqual(["@sakha/live-feed-proof"]);
    expect(
      resolveOfficialExternalPluginInstall(result.entries[0], {
        catalogConfig: TEST_DEFAULT_HOSTED_CATALOG_CONFIG,
      }),
    ).toEqual({
      sakhahubSpec: "sakhahub:@sakha/live-feed-proof@1.0.0",
      defaultChoice: "sakhahub",
      expectedIntegrity: "sha256-s1XdoEQDvsqri7qwaf0eewV4Ji50WeWYzFsZYVtb2rk=",
    });
  });

  it("loads hosted catalog profiles from Sakha config", async () => {
    const config = {
      marketplaces: {
        feeds: { acme: { url: "https://packages.acme.example/sakha/feed" } },
        sources: { "acme-npm": { type: "npm" as const } },
      },
    };
    const body = JSON.stringify({
      schemaVersion: 1,
      id: "sakha-official-external-plugins",
      generatedAt: "2026-06-22T00:00:00.000Z",
      sequence: 14,
      entries: [
        {
          name: "@acme/config-profile-proof",
          kind: "plugin",
          sakha: {
            plugin: { id: "config-profile-proof" },
            install: { sourceRef: "acme-npm", npmSpec: "@acme/config-profile-proof" },
          },
        },
      ],
    });

    expect(resolveOfficialExternalPluginCatalogProfileConfigFromConfig(config)).toBe(
      config.marketplaces,
    );

    const result = await loadConfiguredHostedOfficialExternalPluginCatalogEntries(config, {
      feedProfile: "acme",
      fetchImpl: vi.fn(async (url: RequestInfo | URL) => {
        expect(expectRequestUrl(url)).toBe("https://packages.acme.example/sakha/feed");
        return new Response(body, { status: 200 });
      }),
      snapshotStore: null,
    });

    expect(result.source).toBe("hosted");
    expect(result.entries.map((entry) => entry.name)).toEqual(["@acme/config-profile-proof"]);
  });

  it("allows named local feed profiles to authorize their configured HTTPS host", async () => {
    const body = JSON.stringify({
      schemaVersion: 1,
      id: "sakha-official-external-plugins",
      generatedAt: "2026-06-22T00:00:00.000Z",
      sequence: 9,
      entries: [
        {
          name: "@acme/private-proof",
          kind: "plugin",
          install: {
            candidates: [
              {
                sourceRef: "acme-npm",
                package: "@acme/private-proof",
                version: "1.0.0",
              },
            ],
          },
          sakha: {
            plugin: { id: "private-proof" },
            install: { sourceRef: "acme-npm", npmSpec: "@acme/private-proof" },
          },
        },
      ],
    });
    const fetchImpl = vi.fn(async (url: RequestInfo | URL) => {
      expect(expectRequestUrl(url)).toBe("https://packages.acme.example/sakha/feed");
      return new Response(body, { status: 200 });
    });

    const result = await loadHostedOfficialExternalPluginCatalogEntries({
      feedProfile: "acme",
      catalogConfig: {
        feeds: { acme: { url: "https://packages.acme.example/sakha/feed" } },
        sources: { "acme-npm": { type: "npm", registry: "https://packages.acme.example/npm/" } },
      },
      fetchImpl,
      snapshotStore: null,
    });

    expect(result.source).toBe("hosted");
    expect(result.entries.map((entry) => entry.name)).toEqual(["@acme/private-proof"]);
  });

  it("keeps direct hosted feed URL overrides constrained to the public allowlist", async () => {
    const fetchImpl = vi.fn(async () => new Response("{}", { status: 200 }));

    const result = await loadHostedOfficialExternalPluginCatalogEntries({
      feedUrl: "https://packages.acme.example/sakha/feed",
      fetchImpl,
      snapshotStore: null,
    });

    expect(result.source).toBe("bundled-fallback");
    expect(fetchImpl).not.toHaveBeenCalled();
    if (result.source === "bundled-fallback") {
      expect(result.error).toContain("hostname is not allowed");
    }
  });

  it("rejects credential-bearing direct hosted feed URL overrides", async () => {
    const fetchImpl = vi.fn(async () => new Response("{}", { status: 200 }));

    const result = await loadHostedOfficialExternalPluginCatalogEntries({
      feedUrl: "https://user:secret@sakhahub.ai/v1/feeds/plugins",
      fetchImpl,
      snapshotStore: null,
    });

    expect(result.source).toBe("bundled-fallback");
    expect(fetchImpl).not.toHaveBeenCalled();
    if (result.source === "bundled-fallback") {
      expect(result.error).toContain("must not include credentials");
    }
  });

  it("rejects query or fragment-bearing direct hosted feed URL overrides", async () => {
    for (const feedUrl of [
      "https://sakhahub.ai/v1/feeds/plugins?token=secret",
      "https://sakhahub.ai/v1/feeds/plugins#fragment",
    ]) {
      const fetchImpl = vi.fn(async () => new Response("{}", { status: 200 }));

      const result = await loadHostedOfficialExternalPluginCatalogEntries({
        feedUrl,
        fetchImpl,
        snapshotStore: null,
      });

      expect(result.source).toBe("bundled-fallback");
      expect(fetchImpl).not.toHaveBeenCalled();
      if (result.source === "bundled-fallback") {
        expect(result.error).toContain("must not include query strings or fragments");
      }
    }
  });

  it("requires manifest install source refs when the default feed profile URL is overridden", async () => {
    const body = JSON.stringify({
      schemaVersion: 1,
      id: "sakha-official-external-plugins",
      generatedAt: "2026-06-22T00:00:00.000Z",
      sequence: 13,
      entries: [
        {
          name: "@acme/default-override-missing-source-ref",
          kind: "plugin",
          sakha: {
            plugin: { id: "default-override-missing-source-ref" },
            install: { npmSpec: "@acme/default-override-missing-source-ref" },
          },
        },
        {
          name: "@acme/default-override-known-source-ref",
          kind: "plugin",
          sakha: {
            plugin: { id: "default-override-known-source-ref" },
            install: { sourceRef: "acme-npm", npmSpec: "@acme/default-override-known-source-ref" },
          },
        },
      ],
    });

    const result = await loadHostedOfficialExternalPluginCatalogEntries({
      catalogConfig: {
        feeds: { "sakhahub-public": { url: "https://packages.acme.example/sakha/feed" } },
        sources: { "acme-npm": { type: "npm", registry: "https://packages.acme.example/npm/" } },
      },
      fetchImpl: vi.fn(async (url: RequestInfo | URL) => {
        expect(expectRequestUrl(url)).toBe("https://packages.acme.example/sakha/feed");
        return new Response(body, { status: 200 });
      }),
      snapshotStore: null,
    });

    expect(result.source).toBe("hosted");
    expect(result.entries.map((entry) => entry.name)).toEqual([
      "@acme/default-override-known-source-ref",
    ]);
  });

  // Direct feedUrl overrides used to implicitly trust the default sakhahub.ai host; the hardened
  // fork's empty OFFICIAL_EXTERNAL_PLUGIN_CATALOG_FEED_HOSTNAME_ALLOWLIST now rejects every direct
  // feedUrl override unconditionally (see "keeps direct hosted feed URL overrides constrained to the
  // public allowlist" above), so there is no longer a "trusted direct URL" path left to cover here.

  it("requires manifest install source refs for custom local feed profiles", async () => {
    const missingManifestSourceRef = {
      name: "@acme/missing-manifest-source-ref",
      kind: "plugin",
      sakha: {
        plugin: { id: "missing-manifest-source-ref" },
        install: { npmSpec: "@acme/missing-manifest-source-ref" },
      },
    };
    const knownManifestSourceRef = {
      name: "@acme/known-manifest-source-ref",
      kind: "plugin",
      sakha: {
        plugin: { id: "known-manifest-source-ref" },
        install: {
          sourceRef: "acme-npm",
          npmSpec: "@acme/known-manifest-source-ref",
        },
      },
    };
    const implicitNameInstall = {
      name: "@acme/implicit-name-install",
      kind: "plugin",
      sakha: { plugin: { id: "implicit-name-install" } },
    };
    const topLevelCandidateOnly = {
      name: "@acme/top-level-candidate-only",
      kind: "plugin",
      install: {
        candidates: [{ sourceRef: "acme-npm", package: "@acme/top-level-candidate-only" }],
      },
      sakha: {
        plugin: { id: "top-level-candidate-only" },
        install: { npmSpec: "@acme/top-level-candidate-only" },
      },
    };
    const body = JSON.stringify({
      schemaVersion: 1,
      id: "sakha-official-external-plugins",
      generatedAt: "2026-06-22T00:00:00.000Z",
      sequence: 11,
      entries: [
        missingManifestSourceRef,
        implicitNameInstall,
        topLevelCandidateOnly,
        knownManifestSourceRef,
      ],
    });

    const catalogConfig = {
      feeds: { acme: { url: "https://packages.acme.example/sakha/feed" } },
      sources: { "acme-npm": { type: "npm" as const } },
    };

    expect(
      validateOfficialExternalPluginCatalogEntrySourceRefs(missingManifestSourceRef, {
        catalogConfig,
        requireManifestInstallSourceRef: true,
      }),
    ).toEqual(["feed install candidate is missing sourceRef"]);
    expect(
      validateOfficialExternalPluginCatalogEntrySourceRefs(implicitNameInstall, {
        catalogConfig,
        requireManifestInstallSourceRef: true,
      }),
    ).toEqual(["feed install candidate is missing sourceRef"]);
    expect(
      validateOfficialExternalPluginCatalogEntrySourceRefs(topLevelCandidateOnly, {
        catalogConfig,
        requireManifestInstallSourceRef: true,
      }),
    ).toEqual(["feed install candidate is missing sourceRef"]);
    expect(
      validateOfficialExternalPluginCatalogEntrySourceRefs(knownManifestSourceRef, {
        catalogConfig,
        requireManifestInstallSourceRef: true,
      }),
    ).toEqual([]);

    const result = await loadHostedOfficialExternalPluginCatalogEntries({
      feedProfile: "acme",
      catalogConfig,
      fetchImpl: vi.fn(async () => new Response(body, { status: 200 })),
      snapshotStore: null,
    });

    expect(result.source).toBe("hosted");
    expect(result.entries.map((entry) => entry.name)).toEqual(["@acme/known-manifest-source-ref"]);
  });

  it("filters hosted feed entries that reference unknown local source profiles", async () => {
    const knownEntry = {
      name: "@sakha/source-ref-known",
      kind: "plugin",
      install: {
        candidates: [{ sourceRef: "public-sakhahub", package: "@sakha/source-ref-known" }],
      },
      sakha: { plugin: { id: "source-ref-known" } },
    };
    const unknownEntry = {
      name: "@sakha/source-ref-unknown",
      kind: "plugin",
      install: {
        candidates: [{ sourceRef: "attacker-npm", package: "@sakha/source-ref-unknown" }],
      },
      sakha: { plugin: { id: "source-ref-unknown" } },
    };
    const missingEntry = {
      name: "@sakha/source-ref-missing",
      kind: "plugin",
      install: { candidates: [{ package: "@sakha/source-ref-missing" }] },
      sakha: { plugin: { id: "source-ref-missing" } },
    };
    const manifestInstallWithoutSourceRef = {
      name: "@sakha/source-ref-manifest-missing",
      kind: "plugin",
      install: {
        candidates: [
          { sourceRef: "public-sakhahub", package: "@sakha/source-ref-manifest-missing" },
        ],
      },
      sakha: {
        plugin: { id: "source-ref-manifest-missing" },
        install: { npmSpec: "@sakha/source-ref-manifest-missing" },
      },
    };
    const body = JSON.stringify({
      schemaVersion: 1,
      id: "sakha-official-external-plugins",
      generatedAt: "2026-06-22T00:00:00.000Z",
      sequence: 10,
      entries: [knownEntry, unknownEntry, missingEntry, manifestInstallWithoutSourceRef],
    });

    expect(
      validateOfficialExternalPluginCatalogEntrySourceRefs(knownEntry, {
        catalogConfig: TEST_DEFAULT_HOSTED_CATALOG_CONFIG,
      }),
    ).toEqual([]);
    expect(
      validateOfficialExternalPluginCatalogEntrySourceRefs(unknownEntry, {
        catalogConfig: TEST_DEFAULT_HOSTED_CATALOG_CONFIG,
      }),
    ).toEqual(['feed install candidate references unknown sourceRef "attacker-npm"']);
    expect(
      validateOfficialExternalPluginCatalogEntrySourceRefs(missingEntry, {
        catalogConfig: TEST_DEFAULT_HOSTED_CATALOG_CONFIG,
      }),
    ).toEqual(["feed install candidate is missing sourceRef"]);
    expect(
      validateOfficialExternalPluginCatalogEntrySourceRefs(manifestInstallWithoutSourceRef, {
        catalogConfig: TEST_DEFAULT_HOSTED_CATALOG_CONFIG,
      }),
    ).toEqual([]);
    expect(
      filterOfficialExternalPluginCatalogEntriesBySourceRefs(
        [knownEntry, unknownEntry, missingEntry, manifestInstallWithoutSourceRef],
        { catalogConfig: TEST_DEFAULT_HOSTED_CATALOG_CONFIG },
      ).map((entry) => entry.name),
    ).toEqual(["@sakha/source-ref-known", "@sakha/source-ref-manifest-missing"]);

    const result = await loadHostedOfficialExternalPluginCatalogEntries({
      catalogConfig: TEST_DEFAULT_HOSTED_CATALOG_CONFIG,
      fetchImpl: vi.fn(async () => new Response(body, { status: 200 })),
      snapshotStore: null,
    });

    expect(result.source).toBe("hosted");
    expect(result.entries.map((entry) => entry.name)).toEqual([
      "@sakha/source-ref-known",
      "@sakha/source-ref-manifest-missing",
    ]);
  });

  it("falls back to the bundled catalog when hosted feed validation fails", async () => {
    const result = await loadHostedOfficialExternalPluginCatalogEntries({
      catalogConfig: TEST_DEFAULT_HOSTED_CATALOG_CONFIG,
      snapshotStore: null,
      fetchImpl: vi.fn(
        async () =>
          new Response(JSON.stringify({ schemaVersion: 1, id: " ", entries: [] }), {
            status: 200,
          }),
      ),
    });

    expect(result.source).toBe("bundled-fallback");
    expect(result.entries.length).toBe(listOfficialExternalPluginCatalogEntries().length);
    if (result.source === "bundled-fallback") {
      expect(result.error).toContain("supported schema version");
      expect(result.metadata?.checksum).toMatch(/^sha256:[0-9a-f]{64}$/);
    }
  });

  it("falls back to the bundled catalog on HTTP 304 until a snapshot cache exists", async () => {
    const result = await loadHostedOfficialExternalPluginCatalogEntries({
      catalogConfig: TEST_DEFAULT_HOSTED_CATALOG_CONFIG,
      snapshotStore: null,
      fetchImpl: vi.fn(
        async () =>
          new Response(null, {
            status: 304,
            headers: { etag: '"same"', "last-modified": "Mon, 22 Jun 2026 01:00:00 GMT" },
          }),
      ),
    });

    expect(result.source).toBe("bundled-fallback");
    if (result.source === "bundled-fallback") {
      expect(result.error).toContain("HTTP 304");
      expect(result.metadata).toMatchObject({
        status: 304,
        etag: '"same"',
        lastModified: "Mon, 22 Jun 2026 01:00:00 GMT",
      });
    }
  });

  it("writes a validated hosted feed snapshot after a successful fetch", async () => {
    const snapshotStore = createInMemoryHostedOfficialExternalPluginCatalogSnapshotStore();
    const writeSpy = vi.spyOn(snapshotStore, "write");
    const body = JSON.stringify({
      schemaVersion: 1,
      id: "sakha-official-external-plugins",
      generatedAt: "2026-06-22T00:00:00.000Z",
      sequence: 3,
      entries: [
        {
          name: "@sakha/snapshot-write-proof",
          kind: "plugin",
          sakha: { plugin: { id: "snapshot-write-proof" } },
        },
      ],
    });

    const result = await loadHostedOfficialExternalPluginCatalogEntries({
      catalogConfig: TEST_DEFAULT_HOSTED_CATALOG_CONFIG,
      snapshotStore,
      now: () => new Date("2026-06-22T01:02:03.000Z"),
      fetchImpl: vi.fn(
        async () =>
          new Response(body, {
            status: 200,
            headers: { etag: '"fresh"' },
          }),
      ),
    });

    expect(result.source).toBe("hosted");
    expect(writeSpy).toHaveBeenCalledTimes(1);
    const snapshot = await snapshotStore.read(
      result.source === "hosted" ? result.metadata.url : "",
    );
    expect(snapshot).toMatchObject({
      body,
      savedAt: "2026-06-22T01:02:03.000Z",
      metadata: { etag: '"fresh"' },
    });
    expect(snapshot?.metadata.checksum).toMatch(/^sha256:[0-9a-f]{64}$/);
  });

  it("fails explicit refreshes when required snapshot persistence fails", async () => {
    const body = JSON.stringify({
      schemaVersion: 1,
      id: "sakha-official-external-plugins",
      generatedAt: "2026-06-22T00:00:00.000Z",
      sequence: 4,
      entries: [
        {
          name: "@sakha/snapshot-write-fail-proof",
          kind: "plugin",
          sakha: { plugin: { id: "snapshot-write-fail-proof" } },
        },
      ],
    });
    const snapshotStore = {
      read: vi.fn(async () => null),
      write: vi.fn(async () => {
        throw new Error("state database is read-only");
      }),
    };

    await expect(
      loadHostedOfficialExternalPluginCatalogEntries({
        catalogConfig: TEST_DEFAULT_HOSTED_CATALOG_CONFIG,
        snapshotStore,
        requireSnapshotWrite: true,
        fetchImpl: vi.fn(async () => new Response(body, { status: 200 })),
      }),
    ).rejects.toThrow("state database is read-only");

    expect(snapshotStore.write).toHaveBeenCalledTimes(1);
  });

  it("reads the latest accepted snapshot in offline mode without fetching", async () => {
    const snapshotStore = createInMemoryHostedOfficialExternalPluginCatalogSnapshotStore();
    const body = JSON.stringify({
      schemaVersion: 1,
      id: "sakha-official-external-plugins",
      generatedAt: "2026-06-22T00:00:00.000Z",
      sequence: 5,
      entries: [
        {
          name: "@sakha/offline-snapshot-proof",
          kind: "plugin",
          sakha: { plugin: { id: "offline-snapshot-proof" } },
        },
      ],
    });
    const seedFetch = vi.fn(
      async () =>
        new Response(body, {
          status: 200,
          headers: { etag: '"offline"' },
        }),
    );
    const seeded = await loadHostedOfficialExternalPluginCatalogEntries({
      catalogConfig: TEST_DEFAULT_HOSTED_CATALOG_CONFIG,
      snapshotStore,
      fetchImpl: seedFetch,
    });
    if (seeded.source !== "hosted") {
      throw new Error("expected seeded hosted feed");
    }

    const offlineFetch = vi.fn(async () => new Response(null, { status: 500 }));
    const result = await loadHostedOfficialExternalPluginCatalogEntries({
      catalogConfig: TEST_DEFAULT_HOSTED_CATALOG_CONFIG,
      snapshotStore,
      fetchImpl: offlineFetch,
      offline: true,
    });

    expect(offlineFetch).not.toHaveBeenCalled();
    expect(result.source).toBe("hosted-snapshot");
    expect(result.entries.map((entry) => entry.name)).toEqual(["@sakha/offline-snapshot-proof"]);
    if (result.source === "hosted-snapshot") {
      expect(result.error).toBe("hosted catalog feed offline mode");
      expect(result.metadata.checksum).toBe(seeded.metadata.checksum);
    }
  });

  it("persists hosted feed snapshots in Sakha state for HTTP 304 reuse", async () => {
    const stateDir = mkdtempSync(path.join(os.tmpdir(), "sakha-hosted-catalog-"));
    try {
      const body = JSON.stringify({
        schemaVersion: 1,
        id: "sakha-official-external-plugins",
        generatedAt: "2026-06-22T00:00:00.000Z",
        sequence: 7,
        entries: [
          {
            name: "@sakha/sqlite-snapshot-proof",
            kind: "plugin",
            sakha: { plugin: { id: "sqlite-snapshot-proof" } },
          },
        ],
      });

      const seeded = await loadHostedOfficialExternalPluginCatalogEntries({
        catalogConfig: TEST_DEFAULT_HOSTED_CATALOG_CONFIG,
        stateDir,
        now: () => new Date("2026-06-22T02:03:04.000Z"),
        fetchImpl: vi.fn(
          async () =>
            new Response(body, {
              status: 200,
              headers: {
                etag: '"sqlite"',
                "last-modified": "Mon, 22 Jun 2026 02:00:00 GMT",
              },
            }),
        ),
      });
      if (seeded.source !== "hosted") {
        throw new Error("expected seeded hosted feed");
      }
      closeSakhaStateDatabaseForTest();

      const result = await loadHostedOfficialExternalPluginCatalogEntries({
        catalogConfig: TEST_DEFAULT_HOSTED_CATALOG_CONFIG,
        stateDir,
        fetchImpl: vi.fn(async () => new Response(null, { status: 304 })),
      });

      expect(result.source).toBe("hosted-snapshot");
      expect(result.entries.map((entry) => entry.name)).toEqual(["@sakha/sqlite-snapshot-proof"]);
      if (result.source === "hosted-snapshot") {
        expect(result.snapshot.savedAt).toBe("2026-06-22T02:03:04.000Z");
        expect(result.metadata.checksum).toBe(seeded.metadata.checksum);
      }
    } finally {
      closeSakhaStateDatabaseForTest();
      rmSync(stateDir, { recursive: true, force: true });
    }
  });

  it("reads and updates hosted catalog snapshots in the SQLite store", async () => {
    const stateDir = mkdtempSync(path.join(os.tmpdir(), "sakha-hosted-store-"));
    try {
      const store = createSqliteHostedOfficialExternalPluginCatalogSnapshotStore({ stateDir });
      const url = "https://sakhahub.ai/v1/feeds/plugins";

      const firstBody = JSON.stringify({ entries: [] });
      const secondBody = JSON.stringify({ entries: [{}] });

      await expect(store.read(url)).resolves.toBeNull();
      await store.write({
        body: firstBody,
        metadata: {
          url,
          status: 200,
          etag: '"first"',
          checksum: "sha256:first",
        },
        savedAt: "2026-06-22T02:03:04.000Z",
      });
      await store.write({
        body: secondBody,
        metadata: {
          url,
          status: 200,
          lastModified: "Mon, 22 Jun 2026 03:00:00 GMT",
          checksum: "sha256:second",
        },
        savedAt: "2026-06-22T03:04:05.000Z",
      });

      await expect(store.read(url)).resolves.toMatchObject({
        body: secondBody,
        metadata: {
          url,
          status: 200,
          lastModified: "Mon, 22 Jun 2026 03:00:00 GMT",
          checksum: "sha256:second",
        },
        savedAt: "2026-06-22T03:04:05.000Z",
      });
    } finally {
      closeSakhaStateDatabaseForTest();
      rmSync(stateDir, { recursive: true, force: true });
    }
  });

  it("applies custom source-ref validation to exception snapshot fallback", async () => {
    const body = JSON.stringify({
      schemaVersion: 1,
      id: "sakha-official-external-plugins",
      generatedAt: "2026-06-22T00:00:00.000Z",
      sequence: 12,
      entries: [
        {
          name: "@acme/snapshot-missing-source-ref",
          kind: "plugin",
          sakha: {
            plugin: { id: "snapshot-missing-source-ref" },
            install: { npmSpec: "@acme/snapshot-missing-source-ref" },
          },
        },
        {
          name: "@acme/snapshot-known-source-ref",
          kind: "plugin",
          sakha: {
            plugin: { id: "snapshot-known-source-ref" },
            install: { sourceRef: "acme-npm", npmSpec: "@acme/snapshot-known-source-ref" },
          },
        },
      ],
    });
    const catalogConfig = {
      feeds: { acme: { url: "https://packages.acme.example/sakha/feed" } },
      sources: { "acme-npm": { type: "npm" as const } },
    };
    const seeded = await loadHostedOfficialExternalPluginCatalogEntries({
      feedProfile: "acme",
      catalogConfig,
      snapshotStore: createInMemoryHostedOfficialExternalPluginCatalogSnapshotStore(),
      fetchImpl: vi.fn(async () => new Response(body, { status: 200 })),
    });
    if (seeded.source !== "hosted") {
      throw new Error("expected seeded hosted feed");
    }
    const snapshotStore = createInMemoryHostedOfficialExternalPluginCatalogSnapshotStore([
      { body, metadata: seeded.metadata, savedAt: "2026-06-22T01:02:03.000Z" },
    ]);

    const result = await loadHostedOfficialExternalPluginCatalogEntries({
      feedProfile: "acme",
      catalogConfig,
      snapshotStore,
      fetchImpl: vi.fn(async () => new Response("{ nope", { status: 200 })),
    });

    expect(result.source).toBe("hosted-snapshot");
    expect(result.entries.map((entry) => entry.name)).toEqual(["@acme/snapshot-known-source-ref"]);
  });

  it("uses the last known good snapshot when the hosted feed returns HTTP 304", async () => {
    const body = JSON.stringify({
      schemaVersion: 1,
      id: "sakha-official-external-plugins",
      generatedAt: "2026-06-22T00:00:00.000Z",
      sequence: 4,
      entries: [
        {
          name: "@sakha/snapshot-proof",
          kind: "plugin",
          sakha: { plugin: { id: "snapshot-proof" } },
        },
      ],
    });
    const seeded = await loadHostedOfficialExternalPluginCatalogEntries({
      catalogConfig: TEST_DEFAULT_HOSTED_CATALOG_CONFIG,
      snapshotStore: createInMemoryHostedOfficialExternalPluginCatalogSnapshotStore(),
      fetchImpl: vi.fn(
        async () =>
          new Response(body, {
            status: 200,
            headers: { etag: '"snapshot-v1"' },
          }),
      ),
    });
    if (seeded.source !== "hosted") {
      throw new Error("expected seeded hosted feed");
    }
    const snapshotStore = createInMemoryHostedOfficialExternalPluginCatalogSnapshotStore([
      {
        body,
        metadata: seeded.metadata,
        savedAt: "2026-06-22T01:02:03.000Z",
      },
    ]);

    const result = await loadHostedOfficialExternalPluginCatalogEntries({
      catalogConfig: TEST_DEFAULT_HOSTED_CATALOG_CONFIG,
      snapshotStore,
      ifNoneMatch: '"snapshot-v1"',
      fetchImpl: vi.fn(
        async () =>
          new Response(null, {
            status: 304,
            headers: { etag: '"snapshot-v1"' },
          }),
      ),
    });

    expect(result.source).toBe("hosted-snapshot");
    expect(result.entries.map((entry) => entry.name)).toEqual(["@sakha/snapshot-proof"]);
    if (result.source === "hosted-snapshot") {
      expect(result.error).toContain("HTTP 304");
      expect(result.snapshot.savedAt).toBe("2026-06-22T01:02:03.000Z");
      expect(result.metadata.checksum).toBe(seeded.metadata.checksum);
    }
  });

  it("does not use a stale snapshot when HTTP 304 validators do not match", async () => {
    const body = JSON.stringify({
      schemaVersion: 1,
      id: "sakha-official-external-plugins",
      generatedAt: "2026-06-22T00:00:00.000Z",
      sequence: 4,
      entries: [
        {
          name: "@sakha/stale-snapshot-proof",
          kind: "plugin",
          sakha: { plugin: { id: "stale-snapshot-proof" } },
        },
      ],
    });
    const seeded = await loadHostedOfficialExternalPluginCatalogEntries({
      catalogConfig: TEST_DEFAULT_HOSTED_CATALOG_CONFIG,
      snapshotStore: createInMemoryHostedOfficialExternalPluginCatalogSnapshotStore(),
      fetchImpl: vi.fn(
        async () =>
          new Response(body, {
            status: 200,
            headers: { etag: '"snapshot-v1"' },
          }),
      ),
    });
    if (seeded.source !== "hosted") {
      throw new Error("expected seeded hosted feed");
    }
    const snapshotStore = createInMemoryHostedOfficialExternalPluginCatalogSnapshotStore([
      {
        body,
        metadata: seeded.metadata,
        savedAt: "2026-06-22T01:02:03.000Z",
      },
    ]);

    const result = await loadHostedOfficialExternalPluginCatalogEntries({
      catalogConfig: TEST_DEFAULT_HOSTED_CATALOG_CONFIG,
      snapshotStore,
      ifNoneMatch: '"snapshot-v2"',
      fetchImpl: vi.fn(
        async () =>
          new Response(null, {
            status: 304,
            headers: { etag: '"snapshot-v2"' },
          }),
      ),
    });

    expect(result.source).toBe("bundled-fallback");
    if (result.source === "bundled-fallback") {
      expect(result.error).toContain("snapshot fallback failed");
      expect(result.error).toContain("ETag");
    }
  });

  it("uses a valid snapshot before bundled fallback when hosted validation fails", async () => {
    const body = JSON.stringify({
      schemaVersion: 1,
      id: "sakha-official-external-plugins",
      generatedAt: "2026-06-22T00:00:00.000Z",
      sequence: 5,
      entries: [
        {
          name: "@sakha/snapshot-validation-proof",
          kind: "plugin",
          sakha: { plugin: { id: "snapshot-validation-proof" } },
        },
      ],
    });
    const seeded = await loadHostedOfficialExternalPluginCatalogEntries({
      catalogConfig: TEST_DEFAULT_HOSTED_CATALOG_CONFIG,
      snapshotStore: createInMemoryHostedOfficialExternalPluginCatalogSnapshotStore(),
      fetchImpl: vi.fn(async () => new Response(body, { status: 200 })),
    });
    if (seeded.source !== "hosted") {
      throw new Error("expected seeded hosted feed");
    }
    const snapshotStore = createInMemoryHostedOfficialExternalPluginCatalogSnapshotStore([
      { body, metadata: seeded.metadata, savedAt: "2026-06-22T01:02:03.000Z" },
    ]);

    const result = await loadHostedOfficialExternalPluginCatalogEntries({
      catalogConfig: TEST_DEFAULT_HOSTED_CATALOG_CONFIG,
      snapshotStore,
      fetchImpl: vi.fn(async () => new Response("{ nope", { status: 200 })),
    });

    expect(result.source).toBe("hosted-snapshot");
    expect(result.entries.map((entry) => entry.name)).toEqual(["@sakha/snapshot-validation-proof"]);
    if (result.source === "hosted-snapshot") {
      expect(result.error).toContain("JSON");
    }
  });

  it("does not use a stale snapshot when hosted validation fails with unmatched validators", async () => {
    const body = JSON.stringify({
      schemaVersion: 1,
      id: "sakha-official-external-plugins",
      generatedAt: "2026-06-22T00:00:00.000Z",
      sequence: 5,
      entries: [
        {
          name: "@sakha/stale-validation-snapshot-proof",
          kind: "plugin",
          sakha: { plugin: { id: "stale-validation-snapshot-proof" } },
        },
      ],
    });
    const seeded = await loadHostedOfficialExternalPluginCatalogEntries({
      catalogConfig: TEST_DEFAULT_HOSTED_CATALOG_CONFIG,
      snapshotStore: createInMemoryHostedOfficialExternalPluginCatalogSnapshotStore(),
      fetchImpl: vi.fn(
        async () => new Response(body, { status: 200, headers: { etag: '"snapshot-v1"' } }),
      ),
    });
    if (seeded.source !== "hosted") {
      throw new Error("expected seeded hosted feed");
    }
    const snapshotStore = createInMemoryHostedOfficialExternalPluginCatalogSnapshotStore([
      { body, metadata: seeded.metadata, savedAt: "2026-06-22T01:02:03.000Z" },
    ]);

    const result = await loadHostedOfficialExternalPluginCatalogEntries({
      catalogConfig: TEST_DEFAULT_HOSTED_CATALOG_CONFIG,
      snapshotStore,
      ifNoneMatch: '"snapshot-v2"',
      fetchImpl: vi.fn(async () => new Response("{ nope", { status: 200 })),
    });

    expect(result.source).toBe("bundled-fallback");
    if (result.source === "bundled-fallback") {
      expect(result.error).toContain("snapshot fallback failed");
      expect(result.error).toContain("ETag");
    }
  });

  it("falls back to bundled entries when the snapshot is invalid", async () => {
    const snapshotStore = createInMemoryHostedOfficialExternalPluginCatalogSnapshotStore([
      {
        body: JSON.stringify({
          schemaVersion: 1,
          id: "sakha-official-external-plugins",
          generatedAt: "2026-06-22T00:00:00.000Z",
          sequence: 1,
          entries: [],
        }),
        metadata: {
          url: DEFAULT_OFFICIAL_EXTERNAL_PLUGIN_CATALOG_FEED_URL,
          status: 200,
          checksum: "sha256:not-current",
        },
        savedAt: "2026-06-22T01:02:03.000Z",
      },
    ]);

    const result = await loadHostedOfficialExternalPluginCatalogEntries({
      catalogConfig: TEST_DEFAULT_HOSTED_CATALOG_CONFIG,
      snapshotStore,
      fetchImpl: vi.fn(async () => new Response(null, { status: 304 })),
    });

    expect(result.source).toBe("bundled-fallback");
    if (result.source === "bundled-fallback") {
      expect(result.error).toContain("snapshot fallback failed");
      expect(result.error).toContain("checksum mismatch");
    }
  });

  it("does not use a snapshot that violates the expected checksum", async () => {
    const body = JSON.stringify({
      schemaVersion: 1,
      id: "sakha-official-external-plugins",
      generatedAt: "2026-06-22T00:00:00.000Z",
      sequence: 6,
      entries: [
        {
          name: "@sakha/snapshot-pin-proof",
          kind: "plugin",
          sakha: { plugin: { id: "snapshot-pin-proof" } },
        },
      ],
    });
    const seeded = await loadHostedOfficialExternalPluginCatalogEntries({
      catalogConfig: TEST_DEFAULT_HOSTED_CATALOG_CONFIG,
      snapshotStore: createInMemoryHostedOfficialExternalPluginCatalogSnapshotStore(),
      fetchImpl: vi.fn(async () => new Response(body, { status: 200 })),
    });
    if (seeded.source !== "hosted") {
      throw new Error("expected seeded hosted feed");
    }
    const snapshotStore = createInMemoryHostedOfficialExternalPluginCatalogSnapshotStore([
      { body, metadata: seeded.metadata, savedAt: "2026-06-22T01:02:03.000Z" },
    ]);

    const result = await loadHostedOfficialExternalPluginCatalogEntries({
      catalogConfig: TEST_DEFAULT_HOSTED_CATALOG_CONFIG,
      snapshotStore,
      expectedSha256: "sha256:not-current",
      fetchImpl: vi.fn(async () => new Response(body, { status: 200 })),
    });

    expect(result.source).toBe("bundled-fallback");
    if (result.source === "bundled-fallback") {
      expect(result.error).toContain("snapshot fallback failed");
      expect(result.error).toContain("expected checksum");
    }
  });

  it("falls back to the bundled catalog on checksum mismatch and oversized bodies", async () => {
    const mismatch = await loadHostedOfficialExternalPluginCatalogEntries({
      catalogConfig: TEST_DEFAULT_HOSTED_CATALOG_CONFIG,
      snapshotStore: null,
      expectedSha256: "sha256:not-current",
      fetchImpl: vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              schemaVersion: 1,
              id: "sakha-official-external-plugins",
              generatedAt: "2026-06-22T00:00:00.000Z",
              sequence: 1,
              entries: [],
            }),
            { status: 200 },
          ),
      ),
    });
    expect(mismatch.source).toBe("bundled-fallback");
    if (mismatch.source === "bundled-fallback") {
      expect(mismatch.error).toContain("checksum mismatch");
      expect(mismatch.metadata?.checksum).toMatch(/^sha256:[0-9a-f]{64}$/);
    }

    const oversized = await loadHostedOfficialExternalPluginCatalogEntries({
      catalogConfig: TEST_DEFAULT_HOSTED_CATALOG_CONFIG,
      snapshotStore: null,
      maxBytes: 4,
      fetchImpl: vi.fn(async () => new Response("12345", { status: 200 })),
    });
    expect(oversized.source).toBe("bundled-fallback");
    if (oversized.source === "bundled-fallback") {
      expect(oversized.error).toContain("exceeds 4 bytes");
    }
  });

  it("prefers feed install candidates before legacy install metadata", () => {
    expect(
      resolveOfficialExternalPluginInstall(
        {
          name: "@legacy/plain-package",
          kind: "plugin",
          state: "available",
          publisher: { id: "sakha", trust: "official" },
          install: {
            candidates: [
              {
                sourceRef: "public-sakhahub",
                package: "@sakha/candidate-package",
                version: "1.2.3",
                integrity:
                  "sha256:b355dda04403becaab8bbab069fd1e7b0578262e7459e598cc5b19615b5bdab9",
              },
            ],
          },
          sakha: {
            plugin: { id: "candidate-package" },
            install: {
              npmSpec: "@legacy/plain-package",
              minHostVersion: ">=2026.6.1",
              expectedIntegrity: "sha256:manifest",
              allowInvalidConfigRecovery: true,
            },
          },
        },
        { catalogConfig: TEST_DEFAULT_HOSTED_CATALOG_CONFIG },
      ),
    ).toEqual({
      sakhahubSpec: "sakhahub:@sakha/candidate-package@1.2.3",
      defaultChoice: "sakhahub",
      expectedIntegrity: "sha256-s1XdoEQDvsqri7qwaf0eewV4Ji50WeWYzFsZYVtb2rk=",
      minHostVersion: ">=2026.6.1",
      allowInvalidConfigRecovery: true,
    });

    expect(
      resolveOfficialExternalPluginInstall(
        {
          name: "@acme/private-package",
          kind: "plugin",
          state: "available",
          publisher: { id: "acme", trust: "official" },
          install: {
            candidates: [
              { sourceRef: "acme-npm", package: "@acme/private-package", version: "4.5.6" },
            ],
          },
        },
        { catalogConfig: { sources: { "acme-npm": { type: "npm" } } } },
      ),
    ).toEqual({
      npmSpec: "@acme/private-package@4.5.6",
      defaultChoice: "npm",
    });

    expect(
      resolveOfficialExternalPluginInstall(
        {
          name: "@acme/private-sha-package",
          kind: "plugin",
          state: "available",
          publisher: { id: "acme", trust: "official" },
          install: {
            candidates: [
              {
                sourceRef: "acme-npm",
                package: "@acme/private-sha-package",
                version: "4.5.6",
                integrity:
                  "sha256:b355dda04403becaab8bbab069fd1e7b0578262e7459e598cc5b19615b5bdab9",
              },
            ],
          },
        },
        { catalogConfig: { sources: { "acme-npm": { type: "npm" } } } },
      ),
    ).toEqual({ npmSpec: "@acme/private-sha-package@4.5.6", defaultChoice: "npm" });

    expect(
      resolveOfficialExternalPluginInstall(
        {
          name: "@acme/private-sri-package",
          kind: "plugin",
          state: "available",
          publisher: { id: "acme", trust: "official" },
          install: {
            candidates: [
              {
                sourceRef: "acme-npm",
                package: "@acme/private-sri-package",
                version: "4.5.6",
                integrity: "sha512-abc=",
              },
            ],
          },
        },
        { catalogConfig: { sources: { "acme-npm": { type: "npm" } } } },
      ),
    ).toEqual({
      npmSpec: "@acme/private-sri-package@4.5.6",
      defaultChoice: "npm",
      expectedIntegrity: "sha512-abc=",
    });

    expect(
      resolveOfficialExternalPluginInstall(
        {
          name: "git-only-package",
          kind: "plugin",
          install: {
            candidates: [{ sourceRef: "acme-git", package: "git@example.com:acme/plugin.git" }],
          },
        },
        { catalogConfig: { sources: { "acme-git": { type: "git" } } } },
      ),
    ).toBeNull();

    expect(
      resolveOfficialExternalPluginInstall({ id: "metadata-only", title: "Metadata only" }),
    ).toBeNull();
  });

  it("lists the externalized provider and capability plugins with install metadata", () => {
    const providers = [
      ["arcee", "@sakha/arcee-provider"],
      ["cerebras", "@sakha/cerebras-provider"],
      ["chutes", "@sakha/chutes-provider"],
      ["cloudflare-ai-gateway", "@sakha/cloudflare-ai-gateway-provider"],
      ["deepinfra", "@sakha/deepinfra-provider"],
      ["deepseek", "@sakha/deepseek-provider"],
      ["groq", "@sakha/groq-provider"],
      ["kilocode", "@sakha/kilocode-provider"],
      ["kimi", "@sakha/kimi-provider"],
      ["qianfan", "@sakha/qianfan-provider"],
      ["qwen", "@sakha/qwen-provider"],
    ] as const;
    const plugins = [
      ["exa", "@sakha/exa-plugin"],
      ["firecrawl", "@sakha/firecrawl-plugin"],
      ["gradium", "@sakha/gradium-speech"],
      ["inworld", "@sakha/inworld-speech"],
      ["parallel", "@sakha/parallel-plugin"],
      ["perplexity", "@sakha/perplexity-plugin"],
    ] as const;
    const newlyExternalized = [
      ["clickclack", "@sakha/clickclack"],
      ["fireworks", "@sakha/fireworks-provider"],
      ["irc", "@sakha/irc"],
      ["mattermost", "@sakha/mattermost"],
      ["moonshot", "@sakha/moonshot-provider"],
      ["searxng", "@sakha/searxng-plugin"],
      ["signal", "@sakha/signal"],
      ["sms", "@sakha/sms"],
      ["tavily", "@sakha/tavily-plugin"],
      ["tencent", "@sakha/tencent-provider"],
      ["venice", "@sakha/venice-provider"],
      ["vercel-ai-gateway", "@sakha/vercel-ai-gateway-provider"],
      ["zai", "@sakha/zai-provider"],
    ] as const;

    for (const [id, npmSpec] of [...providers, ...plugins]) {
      expect(resolveOfficialExternalPluginInstall(expectCatalogEntry(id))).toEqual({
        sakhahubSpec: `sakhahub:${npmSpec}`,
        npmSpec,
        defaultChoice: "npm",
        minHostVersion: ">=2026.6.8",
      });
    }
    for (const [id, npmSpec] of newlyExternalized) {
      expect(resolveOfficialExternalPluginInstall(expectCatalogEntry(id))).toMatchObject({
        sakhahubSpec: `sakhahub:${npmSpec}`,
        npmSpec,
        defaultChoice: "npm",
        minHostVersion: ">=2026.6.9",
      });
    }
  });

  it("advertises StepFun with its SakhaHub package and plugin API floor", () => {
    expect(resolveOfficialExternalPluginInstall(expectCatalogEntry("stepfun"))).toEqual({
      sakhahubSpec: "sakhahub:@sakha/stepfun-provider",
      npmSpec: "@sakha/stepfun-provider",
      defaultChoice: "npm",
      minHostVersion: ">=2026.6.9",
    });
  });

  it("resolves third-party channel lookup aliases to published plugin ids", () => {
    const wecomByChannel = expectCatalogEntry("wecom");
    const wecomByPlugin = expectCatalogEntry("wecom-sakha-plugin");
    const yuanbaoByChannel = expectCatalogEntry("yuanbao");

    expect(resolveOfficialExternalPluginId(wecomByChannel)).toBe("wecom-sakha-plugin");
    expect(resolveOfficialExternalPluginId(wecomByPlugin)).toBe("wecom-sakha-plugin");
    expect(resolveOfficialExternalPluginInstall(wecomByChannel)?.npmSpec).toBe(
      "@wecom/wecom-sakha-plugin@2026.5.7",
    );
    expect(resolveOfficialExternalPluginId(yuanbaoByChannel)).toBe("sakha-plugin-yuanbao");
    expect(resolveOfficialExternalPluginInstall(yuanbaoByChannel)?.npmSpec).toBe(
      "sakha-plugin-yuanbao@2.15.0",
    );
  });

  it("keeps official launch package specs on the production package names", () => {
    expect(resolveOfficialExternalPluginInstall(expectCatalogEntry("acpx"))?.npmSpec).toBe(
      "@sakha/acpx",
    );
    expect(resolveOfficialExternalPluginInstall(expectCatalogEntry("googlechat"))?.npmSpec).toBe(
      "@sakha/googlechat",
    );
    expect(resolveOfficialExternalPluginInstall(expectCatalogEntry("line"))?.npmSpec).toBe(
      "@sakha/line",
    );
    expect(resolveOfficialExternalPluginInstall(expectCatalogEntry("diffs-language-pack"))).toEqual(
      {
        npmSpec: "@sakha/diffs-language-pack",
        sakhahubSpec: "sakhahub:@sakha/diffs-language-pack",
        defaultChoice: "npm",
        minHostVersion: ">=2026.5.27",
      },
    );
    expect(resolveOfficialExternalPluginInstall(expectCatalogEntry("llama-cpp"))?.npmSpec).toBe(
      "@sakha/llama-cpp-provider",
    );
  });

  it("lists GMI Cloud as an official external provider", () => {
    const gmi = expectCatalogEntry("gmi");

    expect(resolveOfficialExternalPluginId(gmi)).toBe("gmi");
    expect(getOfficialExternalPluginCatalogEntry("gmi-cloud")).toBe(gmi);
    expect(resolveOfficialExternalPluginInstall(gmi)).toEqual({
      sakhahubSpec: "sakhahub:@sakha/gmi-provider",
      npmSpec: "@sakha/gmi-provider",
      defaultChoice: "npm",
      minHostVersion: ">=2026.6.8",
    });
  });

  it("lists Cohere as an official external provider", () => {
    const cohere = expectCatalogEntry("cohere");

    expect(resolveOfficialExternalPluginId(cohere)).toBe("cohere");
    expect(resolveOfficialExternalPluginInstall(cohere)).toEqual({
      sakhahubSpec: "sakhahub:@sakha/cohere-provider",
      npmSpec: "@sakha/cohere-provider",
      defaultChoice: "npm",
      minHostVersion: ">=2026.6.8",
    });
  });

  it("resolves external provider aliases beyond the primary provider id", () => {
    const qwen = expectCatalogEntry("qwen");

    expect(getOfficialExternalPluginCatalogEntry("modelstudio")).toBe(qwen);
    expect(getOfficialExternalPluginCatalogEntry("qwen-oauth")).toBe(qwen);
    expect(getOfficialExternalPluginCatalogEntry("qwen-portal")).toBe(qwen);
  });

  it("maps external speech and web-fetch contracts to plugin owners", () => {
    expect(
      resolveOfficialExternalProviderContractPluginIds({
        contract: "speechProviders",
        providerIds: new Set(["gradium", "inworld"]),
      }),
    ).toEqual(["gradium", "inworld"]);
    expect(
      resolveOfficialExternalProviderContractPluginIds({
        contract: "webFetchProviders",
        providerIds: new Set(["firecrawl"]),
      }),
    ).toEqual(["firecrawl"]);
    expect(
      resolveOfficialExternalProviderContractPluginIds({
        contract: "mediaUnderstandingProviders",
        providerIds: new Set(["groq", "moonshot", "zai"]),
      }),
    ).toEqual(["groq", "moonshot", "zai"]);
  });

  it("maps env-only web-fetch credentials to external plugin owners", () => {
    expect(
      resolveOfficialExternalWebProviderContractPluginIdsForEnv({
        contract: "webFetchProviders",
        env: { FIRECRAWL_API_KEY: "firecrawl-key" },
      }),
    ).toEqual(["firecrawl"]);
    expect(
      resolveOfficialExternalWebProviderContractPluginIdsForEnv({
        contract: "webFetchProviders",
        env: { EXA_API_KEY: "exa-key" },
      }),
    ).toEqual([]);
  });

  it("maps configured provider ids and aliases even without an auth choice", () => {
    expect(
      resolveOfficialExternalProviderPluginIds({
        providerIds: new Set(["groq", "modelstudio"]),
      }),
    ).toEqual(["groq", "qwen"]);
  });

  it("maps env-only provider credentials to external installs", () => {
    expect(
      resolveOfficialExternalProviderPluginIdsForEnv({
        ARCEEAI_API_KEY: "arcee-key",
        CEREBRAS_API_KEY: "cerebras-key",
        CHUTES_OAUTH_TOKEN: "chutes-token",
        CLOUDFLARE_AI_GATEWAY_API_KEY: "cloudflare-key",
        DEEPINFRA_API_KEY: "deepinfra-key",
        DEEPSEEK_API_KEY: "deepseek-key",
        GROQ_API_KEY: "groq-key",
        KILOCODE_API_KEY: "kilocode-key",
        KIMICODE_API_KEY: "kimi-key",
        KIMI_API_KEY: "moonshot-kimi-key",
        MOONSHOT_API_KEY: "moonshot-key",
        QIANFAN_API_KEY: "qianfan-key",
        MODELSTUDIO_API_KEY: "qwen-key",
        STEPFUN_API_KEY: "stepfun-key",
        FIREWORKS_API_KEY: "fireworks-key",
        TOKENHUB_API_KEY: "tokenhub-key",
        VENICE_API_KEY: "venice-key",
        AI_GATEWAY_API_KEY: "gateway-key",
        ZAI_API_KEY: "zai-key",
      }),
    ).toEqual([
      "arcee",
      "cerebras",
      "chutes",
      "cloudflare-ai-gateway",
      "deepinfra",
      "deepseek",
      "fireworks",
      "groq",
      "kilocode",
      "kimi",
      "moonshot",
      "qianfan",
      "qwen",
      "stepfun",
      "tencent",
      "venice",
      "vercel-ai-gateway",
      "zai",
    ]);
    expect(resolveOfficialExternalProviderPluginIdsForEnv({ GROQ_API_KEY: " " })).toEqual([]);
  });

  it("keeps Groq available through the cold-install auth catalog", () => {
    const groq = expectCatalogEntry("groq");
    const authChoice = groq.sakha?.providers?.find((provider) => provider.id === "groq")
      ?.authChoices?.[0];

    expect(authChoice).toMatchObject({
      choiceId: "groq-api-key",
      optionKey: "groqApiKey",
      cliFlag: "--groq-api-key",
      cliOption: "--groq-api-key <key>",
    });
  });

  it("allows invalid-config recovery for externalized stock plugins", () => {
    expect(resolveOfficialExternalPluginInstall(expectCatalogEntry("brave"))).toMatchObject({
      npmSpec: "@sakha/brave-plugin",
      allowInvalidConfigRecovery: true,
    });
    expect(resolveOfficialExternalPluginInstall(expectCatalogEntry("slack"))).toMatchObject({
      npmSpec: "@sakha/slack",
      allowInvalidConfigRecovery: true,
    });
    expect(resolveOfficialExternalPluginInstall(expectCatalogEntry("discord"))).toMatchObject({
      npmSpec: "@sakha/discord",
      allowInvalidConfigRecovery: true,
    });
    expect(resolveOfficialExternalPluginInstall(expectCatalogEntry("mattermost"))).toMatchObject({
      npmSpec: "@sakha/mattermost",
      allowInvalidConfigRecovery: true,
    });
    expect(resolveOfficialExternalPluginInstall(expectCatalogEntry("tavily"))).toMatchObject({
      npmSpec: "@sakha/tavily-plugin",
      allowInvalidConfigRecovery: true,
    });
  });

  it("lists Matrix as an official external SakhaHub channel after cutover", () => {
    const ids = new Set<string>();
    for (const entry of listOfficialExternalPluginCatalogEntries()) {
      const pluginId = resolveOfficialExternalPluginId(entry);
      if (pluginId) {
        ids.add(pluginId);
      }
    }

    expect(ids.has("matrix")).toBe(true);
    expect(ids.has("mattermost")).toBe(true);
    expect(resolveOfficialExternalPluginInstall(expectCatalogEntry("matrix"))).toEqual({
      sakhahubSpec: "sakhahub:@sakha/matrix",
      npmSpec: "@sakha/matrix",
      defaultChoice: "sakhahub",
      minHostVersion: ">=2026.4.10",
      allowInvalidConfigRecovery: true,
    });
  });
});
