// Plugin SakhaHub release tests validate plugin release metadata and artifacts.
import { execFileSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { delimiter, join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  collectPublishablePluginPackages,
  SAKHA_PLUGIN_NPM_REPOSITORY_URL,
} from "../scripts/lib/plugin-npm-release.ts";
import {
  collectSakhaHubPublishablePluginPackages,
  collectSakhaHubVersionGateErrors,
  collectPluginSakhaHubReleasePathsFromGitRange,
  collectPluginSakhaHubReleasePlan,
  resolveChangedSakhaHubPublishablePluginPackages,
  resolveSelectedSakhaHubPublishablePluginPackages,
  type PublishablePluginPackage,
} from "../scripts/lib/plugin-sakhahub-release.ts";
import {
  buildSakhaReleaseSakhaHubPlan,
  buildSakhaReleaseSakhaHubRuntimeState,
  parseSakhaReleaseSakhaHubPlanArgs,
} from "../scripts/lib/sakha-release-sakhahub-plan.ts";
import { cleanupTempDirs, makeTempRepoRoot } from "./helpers/temp-repo.js";

const tempDirs: string[] = [];

afterEach(() => {
  cleanupTempDirs(tempDirs);
});

describe("resolveChangedSakhaHubPublishablePluginPackages", () => {
  const publishablePlugins: PublishablePluginPackage[] = [
    {
      extensionId: "feishu",
      packageDir: "extensions/feishu",
      packageName: "@sakha/feishu",
      version: "2026.4.1",
      channel: "stable",
      publishTag: "latest",
    },
    {
      extensionId: "zalo",
      packageDir: "extensions/zalo",
      packageName: "@sakha/zalo",
      version: "2026.4.1-beta.1",
      channel: "beta",
      publishTag: "beta",
    },
  ];

  it("ignores shared release-tooling changes", () => {
    expect(
      resolveChangedSakhaHubPublishablePluginPackages({
        plugins: publishablePlugins,
        changedPaths: ["pnpm-lock.yaml"],
      }),
    ).toStrictEqual([]);
  });
});

describe("collectSakhaHubPublishablePluginPackages", () => {
  it("requires the SakhaHub external plugin contract", () => {
    const repoDir = createTempPluginRepo({
      includeSakhaHubContract: false,
    });

    expect(() => collectSakhaHubPublishablePluginPackages(repoDir)).toThrow(
      "sakha.compat.pluginApi is required for external code plugin packages.",
    );
  });

  it("rejects unsafe extension directory names", () => {
    const repoDir = createTempPluginRepo({
      extensionId: "Demo Plugin",
    });

    expect(() => collectSakhaHubPublishablePluginPackages(repoDir)).toThrow(
      "Demo Plugin: extension directory name must match",
    );
  });

  it("validates only selected package names when filters are provided", () => {
    const repoDir = createTempPluginRepo({
      extraExtensionIds: ["broken-plugin"],
    });
    writeFileSync(
      join(repoDir, "extensions", "broken-plugin", "package.json"),
      JSON.stringify(
        {
          name: "@sakha/broken-plugin",
          version: "2026.4.1",
          sakha: {
            extensions: ["./index.ts"],
            release: {
              publishToSakhaHub: true,
            },
          },
        },
        null,
        2,
      ),
    );

    expect(
      collectSakhaHubPublishablePluginPackages(repoDir, {
        packageNames: ["@sakha/demo-plugin"],
      }).map((plugin) => plugin.packageName),
    ).toEqual(["@sakha/demo-plugin"]);
  });
});

describe("Sakha dual-published plugin metadata", () => {
  const dualPublishedPlugins = [
    {
      extensionId: "cohere",
      packageName: "@sakha/cohere-provider",
      install: {
        sakhahubSpec: "sakhahub:@sakha/cohere-provider",
        defaultChoice: "npm",
        minHostVersion: ">=2026.6.8",
        npmSpec: "@sakha/cohere-provider",
      },
    },
    {
      extensionId: "diagnostics-otel",
      packageName: "@sakha/diagnostics-otel",
      install: {
        sakhahubSpec: "sakhahub:@sakha/diagnostics-otel",
        defaultChoice: "npm",
        minHostVersion: ">=2026.4.25",
        npmSpec: "@sakha/diagnostics-otel",
      },
    },
    {
      extensionId: "diagnostics-prometheus",
      packageName: "@sakha/diagnostics-prometheus",
      install: {
        sakhahubSpec: "sakhahub:@sakha/diagnostics-prometheus",
        defaultChoice: "npm",
        minHostVersion: ">=2026.4.25",
        npmSpec: "@sakha/diagnostics-prometheus",
      },
    },
    {
      extensionId: "gmi",
      packageName: "@sakha/gmi-provider",
      install: {
        sakhahubSpec: "sakhahub:@sakha/gmi-provider",
        defaultChoice: "npm",
        minHostVersion: ">=2026.6.8",
        npmSpec: "@sakha/gmi-provider",
      },
    },
  ] as const;

  it("keeps dual-published plugins selectable through both SakhaHub and npm release paths", () => {
    const packageNames = dualPublishedPlugins.map((plugin) => plugin.packageName);
    const sakhaHubPublishable = collectSakhaHubPublishablePluginPackages(undefined, {
      packageNames,
    });
    const npmPublishable = collectPublishablePluginPackages(undefined, {
      packageNames,
    });

    expect(sakhaHubPublishable.map((plugin) => plugin.packageName)).toEqual(packageNames);
    expect(npmPublishable.map((plugin) => plugin.packageName)).toEqual(packageNames);

    for (const plugin of dualPublishedPlugins) {
      const packageJson = JSON.parse(
        readFileSync(`extensions/${plugin.extensionId}/package.json`, "utf8"),
      ) as {
        sakha?: {
          install?: {
            sakhahubSpec?: string;
            defaultChoice?: string;
            minHostVersion?: string;
            npmSpec?: string;
          };
          release?: {
            publishToSakhaHub?: boolean;
            publishToNpm?: boolean;
          };
        };
      };

      expect(packageJson.sakha?.install).toEqual(plugin.install);
      expect(packageJson.sakha?.release).toEqual({
        publishToSakhaHub: true,
        publishToNpm: true,
      });
    }
  });
});

describe("collectSakhaHubVersionGateErrors", () => {
  it("requires a version bump when a publishable plugin changes", () => {
    const repoDir = createTempPluginRepo();
    const baseRef = git(repoDir, ["rev-parse", "HEAD"]);

    writeFileSync(
      join(repoDir, "extensions", "demo-plugin", "index.ts"),
      "export const demo = 2;\n",
    );
    git(repoDir, ["add", "."]);
    git(repoDir, [
      "-c",
      "user.name=Test",
      "-c",
      "user.email=test@example.com",
      "commit",
      "-m",
      "change plugin",
    ]);
    const headRef = git(repoDir, ["rev-parse", "HEAD"]);

    const errors = collectSakhaHubVersionGateErrors({
      rootDir: repoDir,
      plugins: collectSakhaHubPublishablePluginPackages(repoDir),
      gitRange: { baseRef, headRef },
    });

    expect(errors).toEqual([
      "@sakha/demo-plugin@2026.4.1: changed publishable plugin still has the same version in package.json.",
    ]);
  });

  it("does not require a version bump for the first SakhaHub opt-in", () => {
    const repoDir = createTempPluginRepo({
      publishToSakhaHub: false,
    });
    const baseRef = git(repoDir, ["rev-parse", "HEAD"]);

    writeFileSync(
      join(repoDir, "extensions", "demo-plugin", "package.json"),
      JSON.stringify(
        {
          name: "@sakha/demo-plugin",
          version: "2026.4.1",
          type: "module",
          repository: {
            type: "git",
            url: SAKHA_PLUGIN_NPM_REPOSITORY_URL,
          },
          sakha: {
            extensions: ["./index.ts"],
            compat: {
              pluginApi: ">=2026.4.1",
            },
            install: {
              npmSpec: "@sakha/demo-plugin",
            },
            build: {
              sakhaVersion: "2026.4.1",
            },
            release: {
              publishToSakhaHub: true,
            },
          },
        },
        null,
        2,
      ),
    );
    git(repoDir, ["add", "."]);
    git(repoDir, [
      "-c",
      "user.name=Test",
      "-c",
      "user.email=test@example.com",
      "commit",
      "-m",
      "opt in",
    ]);
    const headRef = git(repoDir, ["rev-parse", "HEAD"]);

    const errors = collectSakhaHubVersionGateErrors({
      rootDir: repoDir,
      plugins: collectSakhaHubPublishablePluginPackages(repoDir),
      gitRange: { baseRef, headRef },
    });

    expect(errors).toStrictEqual([]);
  });

  it("does not require a version bump for shared release-tooling changes", () => {
    const repoDir = createTempPluginRepo();
    const { baseRef, headRef } = commitSharedReleaseToolingChange(repoDir);

    const errors = collectSakhaHubVersionGateErrors({
      rootDir: repoDir,
      plugins: collectSakhaHubPublishablePluginPackages(repoDir),
      gitRange: { baseRef, headRef },
    });

    expect(errors).toStrictEqual([]);
  });
});

describe("resolveSelectedSakhaHubPublishablePluginPackages", () => {
  it("selects all publishable plugins when shared release tooling changes", () => {
    const repoDir = createTempPluginRepo({
      extraExtensionIds: ["demo-two"],
    });
    const { baseRef, headRef } = commitSharedReleaseToolingChange(repoDir);

    const selected = resolveSelectedSakhaHubPublishablePluginPackages({
      rootDir: repoDir,
      plugins: collectSakhaHubPublishablePluginPackages(repoDir),
      gitRange: { baseRef, headRef },
    });

    expect(selected.map((plugin) => plugin.extensionId)).toEqual(["demo-plugin", "demo-two"]);
  });

  it("selects all publishable plugins when the shared setup action changes", () => {
    const repoDir = createTempPluginRepo({
      extraExtensionIds: ["demo-two"],
    });
    const baseRef = git(repoDir, ["rev-parse", "HEAD"]);

    mkdirSync(join(repoDir, ".github", "actions", "setup-node-env"), { recursive: true });
    writeFileSync(
      join(repoDir, ".github", "actions", "setup-node-env", "action.yml"),
      "name: setup-node-env\n",
    );
    git(repoDir, ["add", "."]);
    git(repoDir, [
      "-c",
      "user.name=Test",
      "-c",
      "user.email=test@example.com",
      "commit",
      "-m",
      "shared helpers",
    ]);
    const headRef = git(repoDir, ["rev-parse", "HEAD"]);

    const selected = resolveSelectedSakhaHubPublishablePluginPackages({
      rootDir: repoDir,
      plugins: collectSakhaHubPublishablePluginPackages(repoDir),
      gitRange: { baseRef, headRef },
    });

    expect(selected.map((plugin) => plugin.extensionId)).toEqual(["demo-plugin", "demo-two"]);
  });
});

describe("collectPluginSakhaHubReleasePlan", () => {
  it("keeps existing trusted packages with missing versions as normal candidates", async () => {
    const repoDir = createTempPluginRepo();
    const { fetchImpl, requests } = createSakhaHubPlanFetch({
      packages: {
        "@sakha/demo-plugin": {
          status: 200,
          body: {
            package: {},
            owner: {},
          },
        },
      },
      trustedPublishers: {
        "@sakha/demo-plugin": {
          status: 200,
          body: {
            trustedPublisher: {
              repository: "sakha/sakha",
              workflowFilename: "plugin-sakhahub-release.yml",
            },
          },
        },
      },
      versions: {
        "@sakha/demo-plugin@2026.4.1": 404,
      },
    });

    const plan = await collectPluginSakhaHubReleasePlan({
      rootDir: repoDir,
      selection: ["@sakha/demo-plugin"],
      fetchImpl,
      registryBaseUrl: "https://sakhahub.ai",
    });

    expect(plan.candidates.map((plugin) => plugin.packageName)).toEqual(["@sakha/demo-plugin"]);
    expect(plan.bootstrapCandidates).toStrictEqual([]);
    expect(plan.missingTrustedPublisher).toStrictEqual([]);
    expect(requests).toEqual([
      "/api/v1/packages/%40sakha%2Fdemo-plugin",
      "/api/v1/packages/%40sakha%2Fdemo-plugin/trusted-publisher",
      "/api/v1/packages/%40sakha%2Fdemo-plugin/versions/2026.4.1",
    ]);
  });

  it("cancels unused SakhaHub package and version response bodies", async () => {
    const repoDir = createTempPluginRepo();
    const canceled: string[] = [];
    const fetchImpl: typeof fetch = async (input) => {
      const requestUrl =
        typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const url = new URL(requestUrl);

      if (url.pathname === "/api/v1/packages/%40sakha%2Fdemo-plugin") {
        return new Response(
          new ReadableStream<Uint8Array>({
            cancel() {
              canceled.push("package");
            },
          }),
          { status: 200 },
        );
      }
      if (url.pathname === "/api/v1/packages/%40sakha%2Fdemo-plugin/trusted-publisher") {
        return new Response(
          JSON.stringify({
            trustedPublisher: {
              repository: "sakha/sakha",
              workflowFilename: "plugin-sakhahub-release.yml",
            },
          }),
          { status: 200 },
        );
      }
      if (url.pathname === "/api/v1/packages/%40sakha%2Fdemo-plugin/versions/2026.4.1") {
        return new Response(
          new ReadableStream<Uint8Array>({
            cancel() {
              canceled.push("version");
            },
          }),
          { status: 404 },
        );
      }

      throw new Error(`Unexpected SakhaHub request to ${url.pathname}`);
    };

    await collectPluginSakhaHubReleasePlan({
      rootDir: repoDir,
      selection: ["@sakha/demo-plugin"],
      fetchImpl,
      registryBaseUrl: "https://sakhahub.ai",
    });

    expect(canceled).toEqual(["package", "version"]);
  });

  it("retries a rate-limited trusted publisher lookup", async () => {
    const repoDir = createTempPluginRepo();
    let trustedPublisherRequests = 0;
    let rateLimitedBodyCanceled = false;
    let firstTrustedPublisherRequestAt: number | undefined;
    let retryTrustedPublisherRequestAt: number | undefined;
    const fetchImpl: typeof fetch = async (input) => {
      const requestUrl =
        typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const pathname = new URL(requestUrl).pathname;
      if (pathname === "/api/v1/packages/%40sakha%2Fdemo-plugin") {
        return new Response("{}", { status: 200 });
      }
      if (pathname === "/api/v1/packages/%40sakha%2Fdemo-plugin/trusted-publisher") {
        trustedPublisherRequests += 1;
        if (trustedPublisherRequests === 1) {
          firstTrustedPublisherRequestAt = Date.now();
          return new Response(
            new ReadableStream({
              cancel() {
                rateLimitedBodyCanceled = true;
              },
            }),
            { status: 429 },
          );
        }
        retryTrustedPublisherRequestAt = Date.now();
        return new Response(
          JSON.stringify({
            trustedPublisher: {
              repository: "sakha/sakha",
              workflowFilename: "plugin-sakhahub-release.yml",
            },
          }),
          { status: 200 },
        );
      }
      if (pathname === "/api/v1/packages/%40sakha%2Fdemo-plugin/versions/2026.4.1") {
        return new Response("", { status: 404 });
      }
      throw new Error(`Unexpected SakhaHub request to ${pathname}`);
    };

    const plan = await collectPluginSakhaHubReleasePlan({
      rootDir: repoDir,
      selection: ["@sakha/demo-plugin"],
      fetchImpl,
      registryBaseUrl: "https://sakhahub.ai",
    });

    expect(trustedPublisherRequests).toBe(2);
    expect(rateLimitedBodyCanceled).toBe(true);
    expect(retryTrustedPublisherRequestAt).toBeGreaterThanOrEqual(
      (firstTrustedPublisherRequestAt ?? Number.POSITIVE_INFINITY) + 900,
    );
    expect(plan.candidates.map((plugin) => plugin.packageName)).toEqual(["@sakha/demo-plugin"]);
  });

  it("honors an HTTP-date Retry-After header", async () => {
    const repoDir = createTempPluginRepo();
    const retryAfter = "Wed, 21 Oct 2030 07:28:00 GMT";
    const nowSpy = vi.spyOn(Date, "now").mockReturnValue(Date.parse(retryAfter) - 1_000);
    let trustedPublisherRequests = 0;
    let firstTrustedPublisherRequestAt: number | undefined;
    let retryTrustedPublisherRequestAt: number | undefined;
    const fetchImpl: typeof fetch = async (input) => {
      const requestUrl =
        typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const pathname = new URL(requestUrl).pathname;
      if (pathname === "/api/v1/packages/%40sakha%2Fdemo-plugin") {
        return new Response("{}", { status: 200 });
      }
      if (pathname === "/api/v1/packages/%40sakha%2Fdemo-plugin/trusted-publisher") {
        trustedPublisherRequests += 1;
        if (trustedPublisherRequests === 1) {
          firstTrustedPublisherRequestAt = performance.now();
          return new Response("", { status: 429, headers: { "retry-after": retryAfter } });
        }
        retryTrustedPublisherRequestAt = performance.now();
        return new Response(
          JSON.stringify({
            trustedPublisher: {
              repository: "sakha/sakha",
              workflowFilename: "plugin-sakhahub-release.yml",
            },
          }),
          { status: 200 },
        );
      }
      if (pathname === "/api/v1/packages/%40sakha%2Fdemo-plugin/versions/2026.4.1") {
        return new Response("", { status: 404 });
      }
      throw new Error(`Unexpected SakhaHub request to ${pathname}`);
    };

    try {
      await collectPluginSakhaHubReleasePlan({
        rootDir: repoDir,
        selection: ["@sakha/demo-plugin"],
        fetchImpl,
        registryBaseUrl: "https://sakhahub.ai",
      });
    } finally {
      nowSpy.mockRestore();
    }

    expect(trustedPublisherRequests).toBe(2);
    expect(retryTrustedPublisherRequestAt).toBeGreaterThanOrEqual(
      (firstTrustedPublisherRequestAt ?? Number.POSITIVE_INFINITY) + 900,
    );
  });

  it("falls back to the bounded retry schedule for an excessive Retry-After header", async () => {
    const repoDir = createTempPluginRepo();
    let trustedPublisherRequests = 0;
    let firstTrustedPublisherRequestAt: number | undefined;
    let retryTrustedPublisherRequestAt: number | undefined;
    const fetchImpl: typeof fetch = async (input) => {
      const requestUrl =
        typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const pathname = new URL(requestUrl).pathname;
      if (pathname === "/api/v1/packages/%40sakha%2Fdemo-plugin") {
        return new Response("{}", { status: 200 });
      }
      if (pathname === "/api/v1/packages/%40sakha%2Fdemo-plugin/trusted-publisher") {
        trustedPublisherRequests += 1;
        if (trustedPublisherRequests === 1) {
          firstTrustedPublisherRequestAt = Date.now();
          return new Response("", { status: 429, headers: { "retry-after": "999999999999" } });
        }
        retryTrustedPublisherRequestAt = Date.now();
        return new Response(
          JSON.stringify({
            trustedPublisher: {
              repository: "sakha/sakha",
              workflowFilename: "plugin-sakhahub-release.yml",
            },
          }),
          { status: 200 },
        );
      }
      if (pathname === "/api/v1/packages/%40sakha%2Fdemo-plugin/versions/2026.4.1") {
        return new Response("", { status: 404 });
      }
      throw new Error(`Unexpected SakhaHub request to ${pathname}`);
    };

    await collectPluginSakhaHubReleasePlan({
      rootDir: repoDir,
      selection: ["@sakha/demo-plugin"],
      fetchImpl,
      registryBaseUrl: "https://sakhahub.ai",
    });

    expect(trustedPublisherRequests).toBe(2);
    expect(retryTrustedPublisherRequestAt).toBeGreaterThanOrEqual(
      (firstTrustedPublisherRequestAt ?? Number.POSITIVE_INFINITY) + 900,
    );
  });

  it("routes missing package rows to bootstrap candidates instead of normal candidates", async () => {
    const repoDir = createTempPluginRepo();
    const { fetchImpl } = createSakhaHubPlanFetch({
      packages: {
        "@sakha/demo-plugin": {
          status: 404,
        },
      },
    });

    const plan = await collectPluginSakhaHubReleasePlan({
      rootDir: repoDir,
      selection: ["@sakha/demo-plugin"],
      fetchImpl,
      registryBaseUrl: "https://sakhahub.ai",
    });

    expect(plan.candidates).toStrictEqual([]);
    expect(plan.bootstrapCandidates.map((plugin) => plugin.packageName)).toEqual([
      "@sakha/demo-plugin",
    ]);
    expect(plan.bootstrapCandidates[0]).toMatchObject({
      alreadyPublished: false,
      artifactName: "sakhahub-package-sakha-demo-plugin-2026.4.1",
      packageName: "@sakha/demo-plugin",
      version: "2026.4.1",
    });
    expect(plan.missingTrustedPublisher).toStrictEqual([]);
  });

  it("routes existing packages without trusted publisher config out of normal candidates", async () => {
    const repoDir = createTempPluginRepo();
    const { fetchImpl } = createSakhaHubPlanFetch({
      packages: {
        "@sakha/demo-plugin": {
          status: 200,
          body: {
            package: {},
            owner: {},
          },
        },
      },
      trustedPublishers: {
        "@sakha/demo-plugin": {
          status: 200,
          body: {
            trustedPublisher: null,
          },
        },
      },
      versions: {
        "@sakha/demo-plugin@2026.4.1": 404,
      },
    });

    const plan = await collectPluginSakhaHubReleasePlan({
      rootDir: repoDir,
      selection: ["@sakha/demo-plugin"],
      fetchImpl,
      registryBaseUrl: "https://sakhahub.ai",
    });

    expect(plan.candidates).toStrictEqual([]);
    expect(plan.bootstrapCandidates).toStrictEqual([]);
    expect(plan.missingTrustedPublisher.map((plugin) => plugin.packageName)).toEqual([
      "@sakha/demo-plugin",
    ]);
    expect(plan.missingTrustedPublisher[0]).toMatchObject({
      alreadyPublished: false,
      artifactName: "sakhahub-package-sakha-demo-plugin-2026.4.1",
      packageName: "@sakha/demo-plugin",
      version: "2026.4.1",
    });
  });

  it("keeps SakhaHub trusted publisher timeouts active while reading response bodies", async () => {
    const repoDir = createTempPluginRepo();
    const fetchImpl: typeof fetch = async (input) => {
      const requestUrl =
        typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const url = new URL(requestUrl);
      if (url.pathname === "/api/v1/packages/%40sakha%2Fdemo-plugin") {
        return new Response("{}", { status: 200 });
      }
      if (url.pathname === "/api/v1/packages/%40sakha%2Fdemo-plugin/trusted-publisher") {
        return new Response(new ReadableStream<Uint8Array>({ start() {} }), { status: 200 });
      }
      throw new Error(`Unexpected SakhaHub request to ${url.pathname}`);
    };

    await expect(
      collectPluginSakhaHubReleasePlan({
        rootDir: repoDir,
        selection: ["@sakha/demo-plugin"],
        fetchImpl,
        registryBaseUrl: "https://sakhahub.ai",
        requestTimeoutMs: 5,
      }),
    ).rejects.toThrow("SakhaHub request timed out after 5ms");
  });

  it("routes environment-pinned trusted publisher config out of normal candidates", async () => {
    const repoDir = createTempPluginRepo();
    const { fetchImpl } = createSakhaHubPlanFetch({
      packages: {
        "@sakha/demo-plugin": {
          status: 200,
          body: {
            package: {},
            owner: {},
          },
        },
      },
      trustedPublishers: {
        "@sakha/demo-plugin": {
          status: 200,
          body: {
            trustedPublisher: {
              repository: "sakha/sakha",
              workflowFilename: "plugin-sakhahub-release.yml",
              environment: "sakhahub-plugin-release",
            },
          },
        },
      },
      versions: {
        "@sakha/demo-plugin@2026.4.1": 404,
      },
    });

    const plan = await collectPluginSakhaHubReleasePlan({
      rootDir: repoDir,
      selection: ["@sakha/demo-plugin"],
      fetchImpl,
      registryBaseUrl: "https://sakhahub.ai",
    });

    expect(plan.candidates).toStrictEqual([]);
    expect(plan.bootstrapCandidates).toStrictEqual([]);
    expect(plan.missingTrustedPublisher.map((plugin) => plugin.packageName)).toEqual([
      "@sakha/demo-plugin",
    ]);
  });

  it("skips versions that already exist on SakhaHub", async () => {
    const repoDir = createTempPluginRepo();
    const { fetchImpl } = createSakhaHubPlanFetch({
      packages: {
        "@sakha/demo-plugin": {
          status: 200,
          body: {
            package: {},
            owner: {},
          },
        },
      },
      trustedPublishers: {
        "@sakha/demo-plugin": {
          status: 200,
          body: {
            trustedPublisher: null,
          },
        },
      },
      versions: {
        "@sakha/demo-plugin@2026.4.1": 200,
      },
    });

    const plan = await collectPluginSakhaHubReleasePlan({
      rootDir: repoDir,
      selection: ["@sakha/demo-plugin"],
      fetchImpl,
      registryBaseUrl: "https://sakhahub.ai",
    });

    expect(plan.candidates).toStrictEqual([]);
    expect(plan.bootstrapCandidates).toStrictEqual([]);
    expect(plan.missingTrustedPublisher.map((plugin) => plugin.packageName)).toEqual([
      "@sakha/demo-plugin",
    ]);
    expect(plan.missingTrustedPublisher[0]).toMatchObject({
      alreadyPublished: true,
      artifactName: "sakhahub-package-sakha-demo-plugin-2026.4.1",
      packageName: "@sakha/demo-plugin",
      version: "2026.4.1",
    });
    expect(plan.skippedPublished).toHaveLength(1);
    expect(plan.skippedPublished[0]).toEqual({
      alreadyPublished: true,
      artifactName: "sakhahub-package-sakha-demo-plugin-2026.4.1",
      channel: "stable",
      extensionId: "demo-plugin",
      packageDir: "extensions/demo-plugin",
      packageName: "@sakha/demo-plugin",
      publishTag: "latest",
      version: "2026.4.1",
    });
  });

  it("plans selected packages without validating unrelated publishable packages", async () => {
    const repoDir = createTempPluginRepo({
      extraExtensionIds: ["broken-plugin"],
    });
    writeFileSync(
      join(repoDir, "extensions", "broken-plugin", "package.json"),
      JSON.stringify(
        {
          name: "@sakha/broken-plugin",
          version: "2026.4.1",
          sakha: {
            extensions: ["./index.ts"],
            release: {
              publishToSakhaHub: true,
            },
          },
        },
        null,
        2,
      ),
    );

    const plan = await collectPluginSakhaHubReleasePlan({
      rootDir: repoDir,
      selection: ["@sakha/demo-plugin"],
      fetchImpl: createSakhaHubPlanFetch({
        packages: {
          "@sakha/demo-plugin": {
            status: 200,
            body: {
              package: {},
              owner: {},
            },
          },
        },
        trustedPublishers: {
          "@sakha/demo-plugin": {
            status: 200,
            body: {
              trustedPublisher: {
                repository: "sakha/sakha",
                workflowFilename: "plugin-sakhahub-release.yml",
              },
            },
          },
        },
        versions: {
          "@sakha/demo-plugin@2026.4.1": 404,
        },
      }).fetchImpl,
      registryBaseUrl: "https://sakhahub.ai",
    });

    expect(plan.candidates.map((plugin) => plugin.packageName)).toEqual(["@sakha/demo-plugin"]);
    expect(plan.candidates.map((plugin) => plugin.artifactName)).toEqual([
      "sakhahub-package-sakha-demo-plugin-2026.4.1",
    ]);
  });
});

describe("buildSakhaReleaseSakhaHubPlan", () => {
  it("emits a dispatch plan that keeps SakhaHub children on the release tag", async () => {
    const repoDir = createTempPluginRepo({
      extraExtensionIds: ["demo-two", "demo-three"],
    });
    const { fetchImpl } = createSakhaHubPlanFetch({
      packages: {
        "@sakha/demo-plugin": {
          status: 200,
          body: {
            package: {},
            owner: {},
          },
        },
        "@sakha/demo-two": {
          status: 404,
        },
        "@sakha/demo-three": {
          status: 200,
          body: {
            package: {},
            owner: {},
          },
        },
      },
      trustedPublishers: {
        "@sakha/demo-plugin": {
          status: 200,
          body: {
            trustedPublisher: {
              repository: "sakha/sakha",
              workflowFilename: "plugin-sakhahub-release.yml",
            },
          },
        },
        "@sakha/demo-three": {
          status: 200,
          body: {
            trustedPublisher: null,
          },
        },
      },
      versions: {
        "@sakha/demo-plugin@2026.4.1": 404,
        "@sakha/demo-three@2026.4.1": 404,
      },
    });

    const plan = await buildSakhaReleaseSakhaHubPlan(
      {
        releaseTag: "v2026.4.1-beta.1",
        releasePublishBranch: "main",
        releasePublishRunId: "12345",
        pluginPublishScope: "all-publishable",
        plugins: [],
      },
      {
        rootDir: repoDir,
        fetchImpl,
        registryBaseUrl: "https://sakhahub.ai",
      },
    );

    expect(plan.sakhaHubWorkflowRef).toBe("v2026.4.1-beta.1");
    expect(plan.releasePublishBranch).toBe("main");
    expect(plan.normal).toEqual({
      workflow: "plugin-sakhahub-release.yml",
      ref: "v2026.4.1-beta.1",
      shouldDispatch: true,
      packages: ["@sakha/demo-plugin"],
      inputs: {
        publish_scope: "selected",
        plugins: "@sakha/demo-plugin",
        release_publish_run_id: "12345",
        release_publish_branch: "main",
      },
    });
    expect(plan.bootstrap).toEqual({
      workflow: "plugin-sakhahub-new.yml",
      ref: "v2026.4.1-beta.1",
      shouldDispatch: true,
      packages: ["@sakha/demo-two", "@sakha/demo-three"],
      inputs: {
        plugins: "@sakha/demo-two,@sakha/demo-three",
        release_publish_run_id: "12345",
        release_publish_branch: "main",
      },
    });
    expect(new Set([...plan.normal.packages, ...plan.bootstrap.packages]).size).toBe(3);
    expect(plan.summary).toEqual({
      normalCount: 1,
      bootstrapCount: 2,
      missingTrustedPublisherCount: 1,
      normalPlugins: "@sakha/demo-plugin",
      bootstrapPlugins: "@sakha/demo-two,@sakha/demo-three",
      missingTrustedPlugins: "@sakha/demo-three",
    });
    expect(plan.verifier).toEqual({
      sakhaHubWorkflowRef: "v2026.4.1-beta.1",
    });
  });

  it("routes already-published packages missing trusted publisher config to bootstrap repair", async () => {
    const repoDir = createTempPluginRepo();
    const { fetchImpl } = createSakhaHubPlanFetch({
      packages: {
        "@sakha/demo-plugin": {
          status: 200,
          body: {
            package: {},
            owner: {},
          },
        },
      },
      trustedPublishers: {
        "@sakha/demo-plugin": {
          status: 200,
          body: {
            trustedPublisher: null,
          },
        },
      },
      versions: {
        "@sakha/demo-plugin@2026.4.1": 200,
      },
    });

    const plan = await buildSakhaReleaseSakhaHubPlan(
      {
        releaseTag: "v2026.4.1-beta.1",
        releasePublishBranch: "release/2026.4.1",
        releasePublishRunId: "12345",
        pluginPublishScope: "selected",
        plugins: ["@sakha/demo-plugin"],
      },
      {
        rootDir: repoDir,
        fetchImpl,
        registryBaseUrl: "https://sakhahub.ai",
      },
    );

    expect(plan.normal.shouldDispatch).toBe(false);
    expect(plan.bootstrap).toMatchObject({
      workflow: "plugin-sakhahub-new.yml",
      ref: "v2026.4.1-beta.1",
      shouldDispatch: true,
      packages: ["@sakha/demo-plugin"],
      inputs: {
        plugins: "@sakha/demo-plugin",
        release_publish_run_id: "12345",
        release_publish_branch: "release/2026.4.1",
      },
    });
    expect(plan.summary).toMatchObject({
      normalCount: 0,
      bootstrapCount: 1,
      missingTrustedPublisherCount: 1,
      bootstrapPlugins: "@sakha/demo-plugin",
      missingTrustedPlugins: "@sakha/demo-plugin",
    });
  });

  it("rejects incompatible all-publishable plugin selection args", () => {
    expect(() =>
      parseSakhaReleaseSakhaHubPlanArgs([
        "--release-tag",
        "v2026.4.1-beta.1",
        "--release-publish-branch",
        "main",
        "--release-publish-run-id",
        "12345",
        "--plugin-publish-scope",
        "all-publishable",
        "--plugins",
        "@sakha/demo-plugin",
      ]),
    ).toThrow("plugin-publish-scope=all-publishable must not be combined with --plugins.");
  });
});

describe("buildSakhaReleaseSakhaHubRuntimeState", () => {
  it("includes the normal SakhaHub run in verifier args when the release waits for it", () => {
    const state = buildSakhaReleaseSakhaHubRuntimeState({
      repository: "sakha/sakha",
      waitForSakhaHub: true,
      forceSkipSakhaHub: false,
      normalRunId: "111",
      bootstrapRunId: "",
      bootstrapCompleted: false,
    });

    expect(state.verifierArgs).toEqual(["--plugin-sakhahub-run", "111"]);
    expect(state.proofLines.normal).toBe(
      "- plugin SakhaHub publish: https://github.com/sakha/sakha/actions/runs/111",
    );
    expect(state.proofLines.bootstrap).toBe("- plugin SakhaHub bootstrap: not needed");
  });

  it("includes a completed bootstrap run even when there is no normal SakhaHub run", () => {
    const state = buildSakhaReleaseSakhaHubRuntimeState({
      repository: "sakha/sakha",
      waitForSakhaHub: false,
      forceSkipSakhaHub: false,
      normalRunId: "",
      bootstrapRunId: "222",
      bootstrapCompleted: true,
    });

    expect(state.verifierArgs).toEqual(["--plugin-sakhahub-bootstrap-run", "222"]);
    expect(state.proofLines.normal).toBe("- plugin SakhaHub publish: no normal OIDC candidates");
    expect(state.proofLines.bootstrap).toBe(
      "- plugin SakhaHub bootstrap: https://github.com/sakha/sakha/actions/runs/222",
    );
  });

  it("skips SakhaHub verification for non-awaited incomplete runs while keeping proof links", () => {
    const state = buildSakhaReleaseSakhaHubRuntimeState({
      repository: "sakha/sakha",
      waitForSakhaHub: false,
      forceSkipSakhaHub: false,
      normalRunId: "111",
      bootstrapRunId: "222",
      bootstrapCompleted: false,
    });

    expect(state.verifierArgs).toEqual(["--skip-sakhahub"]);
    expect(state.proofLines.normal).toBe(
      "- plugin SakhaHub publish: dispatched separately, not awaited by this proof: https://github.com/sakha/sakha/actions/runs/111",
    );
    expect(state.proofLines.bootstrap).toBe(
      "- plugin SakhaHub bootstrap: dispatched separately, not awaited by this proof: https://github.com/sakha/sakha/actions/runs/222",
    );
  });

  it("keeps completed bootstrap run evidence when the normal SakhaHub run is not awaited", () => {
    const state = buildSakhaReleaseSakhaHubRuntimeState({
      repository: "sakha/sakha",
      waitForSakhaHub: false,
      forceSkipSakhaHub: false,
      normalRunId: "111",
      bootstrapRunId: "222",
      bootstrapCompleted: true,
    });

    expect(state.verifierArgs).toEqual([
      "--skip-sakhahub",
      "--plugin-sakhahub-bootstrap-run",
      "222",
    ]);
    expect(state.proofLines.normal).toBe(
      "- plugin SakhaHub publish: dispatched separately, not awaited by this proof: https://github.com/sakha/sakha/actions/runs/111",
    );
    expect(state.proofLines.bootstrap).toBe(
      "- plugin SakhaHub bootstrap: https://github.com/sakha/sakha/actions/runs/222",
    );
  });

  it("forces skip-sakhahub after a failed child run even if SakhaHub runs completed", () => {
    const state = buildSakhaReleaseSakhaHubRuntimeState({
      repository: "sakha/sakha",
      waitForSakhaHub: true,
      forceSkipSakhaHub: true,
      normalRunId: "111",
      bootstrapRunId: "222",
      bootstrapCompleted: true,
    });

    expect(state.verifierArgs).toEqual(["--skip-sakhahub"]);
    expect(state.proofLines.normal).toBe(
      "- plugin SakhaHub publish: https://github.com/sakha/sakha/actions/runs/111",
    );
    expect(state.proofLines.bootstrap).toBe(
      "- plugin SakhaHub bootstrap: https://github.com/sakha/sakha/actions/runs/222",
    );
  });
});

describe("plugin-sakhahub-publish.sh", () => {
  it("prints help before package or SakhaHub checks", () => {
    const output = execFileSync(
      "bash",
      [join(process.cwd(), "scripts/plugin-sakhahub-publish.sh"), "--help"],
      {
        encoding: "utf8",
      },
    );

    expect(output.trim()).toBe(
      "usage: bash scripts/plugin-sakhahub-publish.sh [--dry-run|--publish|--pack] <package-dir>",
    );
  });

  it("rejects option-like package dirs before package or SakhaHub checks", () => {
    expect(() =>
      execFileSync(
        "bash",
        [join(process.cwd(), "scripts/plugin-sakhahub-publish.sh"), "--dry-run", "--wat"],
        {
          encoding: "utf8",
        },
      ),
    ).toThrow("unexpected plugin SakhaHub package-dir option: --wat");
  });

  it("rejects extra arguments before package or SakhaHub checks", () => {
    expect(() =>
      execFileSync(
        "bash",
        [
          join(process.cwd(), "scripts/plugin-sakhahub-publish.sh"),
          "--dry-run",
          "extensions/demo-plugin",
          "extra",
        ],
        {
          encoding: "utf8",
        },
      ),
    ).toThrow("unexpected plugin SakhaHub publish argument: extra");
  });

  it("previews the publish command through the SakhaHub CLI dry-run preflight", () => {
    const repoDir = createTempPluginRepo();
    const binDir = join(repoDir, "bin");
    const markerPath = join(repoDir, "sakhahub-invoked");
    mkdirSync(binDir, { recursive: true });
    const sakhahubPath = join(binDir, "sakhahub");
    writeFileSync(
      sakhahubPath,
      `#!/usr/bin/env bash
set -euo pipefail
printf '%s\\n' "$*" >> ${JSON.stringify(markerPath)}
if [[ "\${1:-}" == "--workdir" ]]; then
  shift 2
fi
if [[ "\${1:-}" == "package" && "\${2:-}" == "pack" ]]; then
  pack_destination=""
  while [[ "$#" -gt 0 ]]; do
    case "$1" in
      --pack-destination)
        pack_destination="\${2:-}"
        shift 2
        ;;
      *)
        shift
        ;;
    esac
  done
  mkdir -p "$pack_destination"
  pack_path="$pack_destination/sakha-demo-plugin-2026.4.1.tgz"
  printf 'fake tgz\\n' > "$pack_path"
  printf '{"path":"%s","name":"@sakha/demo-plugin","version":"2026.4.1"}\\n' "$pack_path"
fi
exit 0
`,
    );
    chmodSync(sakhahubPath, 0o755);

    const output = execFileSync(
      "bash",
      [
        join(process.cwd(), "scripts/plugin-sakhahub-publish.sh"),
        "--dry-run",
        "extensions/demo-plugin",
      ],
      {
        cwd: repoDir,
        encoding: "utf8",
        env: {
          ...process.env,
          PATH: `${binDir}${delimiter}${process.env.PATH ?? ""}`,
        },
      },
    );

    expect(output).toContain("Publish command: SAKHAHUB_WORKDIR=");
    expect(output).toContain("Resolved SakhaPack:");
    const invocations = readFileSync(markerPath, "utf8");
    const resolvedRepoDir = realpathSync(repoDir);
    expect(invocations).toContain(`--workdir ${resolvedRepoDir}`);
    expect(invocations).toContain(
      `package pack ${join(resolvedRepoDir, "extensions/demo-plugin")}`,
    );
    expect(invocations).toContain("package publish ");
    expect(invocations).toContain(".tgz --tags latest");
    expect(invocations).toContain("--dry-run");
  });

  it("passes a manual override reason when trusted publisher repair requires one", () => {
    const repoDir = createTempPluginRepo();
    const binDir = join(repoDir, "bin");
    const markerPath = join(repoDir, "sakhahub-invoked");
    mkdirSync(binDir, { recursive: true });
    const sakhahubPath = join(binDir, "sakhahub");
    writeFileSync(
      sakhahubPath,
      `#!/usr/bin/env bash
set -euo pipefail
printf '%s\\n' "$*" >> ${JSON.stringify(markerPath)}
if [[ "\${1:-}" == "--workdir" ]]; then
  shift 2
fi
if [[ "\${1:-}" == "package" && "\${2:-}" == "pack" ]]; then
  pack_destination=""
  while [[ "$#" -gt 0 ]]; do
    case "$1" in
      --pack-destination)
        pack_destination="\${2:-}"
        shift 2
        ;;
      *)
        shift
        ;;
    esac
  done
  mkdir -p "$pack_destination"
  pack_path="$pack_destination/sakha-demo-plugin-2026.4.1.tgz"
  printf 'fake tgz\\n' > "$pack_path"
  printf '{"path":"%s","name":"@sakha/demo-plugin","version":"2026.4.1"}\\n' "$pack_path"
fi
exit 0
`,
    );
    chmodSync(sakhahubPath, 0o755);

    execFileSync(
      "bash",
      [
        join(process.cwd(), "scripts/plugin-sakhahub-publish.sh"),
        "--publish",
        "extensions/demo-plugin",
      ],
      {
        cwd: repoDir,
        encoding: "utf8",
        env: {
          ...process.env,
          SAKHA_SAKHAHUB_MANUAL_OVERRIDE_REASON:
            "GitHub Actions trusted publisher repair before OIDC migration",
          PATH: `${binDir}${delimiter}${process.env.PATH ?? ""}`,
        },
      },
    );

    const invocations = readFileSync(markerPath, "utf8");
    expect(invocations).toContain("package publish ");
    expect(invocations).toContain(
      "--manual-override-reason GitHub Actions trusted publisher repair before OIDC migration",
    );
  });

  it("packs a reusable workflow artifact without publishing", () => {
    const repoDir = createTempPluginRepo();
    const binDir = join(repoDir, "bin");
    const markerPath = join(repoDir, "sakhahub-invoked");
    const outputDir = join(repoDir, "sakhahub-artifacts");
    mkdirSync(binDir, { recursive: true });
    const sakhahubPath = join(binDir, "sakhahub");
    writeFileSync(
      sakhahubPath,
      `#!/usr/bin/env bash
set -euo pipefail
printf '%s\\n' "$*" >> ${JSON.stringify(markerPath)}
if [[ "\${1:-}" == "--workdir" ]]; then
  shift 2
fi
if [[ "\${1:-}" == "package" && "\${2:-}" == "pack" ]]; then
  pack_destination=""
  while [[ "$#" -gt 0 ]]; do
    case "$1" in
      --pack-destination)
        pack_destination="\${2:-}"
        shift 2
        ;;
      *)
        shift
        ;;
    esac
  done
  mkdir -p "$pack_destination"
  pack_path="$pack_destination/sakha-demo-plugin-2026.4.1.tgz"
  printf 'fake tgz\\n' > "$pack_path"
  printf '{"path":"%s","name":"@sakha/demo-plugin","version":"2026.4.1"}\\n' "$pack_path"
fi
exit 0
`,
    );
    chmodSync(sakhahubPath, 0o755);

    const output = execFileSync(
      "bash",
      [
        join(process.cwd(), "scripts/plugin-sakhahub-publish.sh"),
        "--pack",
        "extensions/demo-plugin",
      ],
      {
        cwd: repoDir,
        encoding: "utf8",
        env: {
          ...process.env,
          SAKHA_SAKHAHUB_PACK_OUTPUT_DIR: outputDir,
          PATH: `${binDir}${delimiter}${process.env.PATH ?? ""}`,
        },
      },
    );

    expect(output).toContain("Packed SakhaPack:");
    expect(existsSync(join(outputDir, "sakha-demo-plugin-2026.4.1.tgz"))).toBe(true);
    const invocations = readFileSync(markerPath, "utf8");
    expect(invocations).toContain("package pack ");
    expect(invocations).not.toContain("package publish ");
  });
});

describe("collectPluginSakhaHubReleasePathsFromGitRange", () => {
  it("rejects unsafe git refs", () => {
    const repoDir = createTempPluginRepo();
    const headRef = git(repoDir, ["rev-parse", "HEAD"]);

    expect(() =>
      collectPluginSakhaHubReleasePathsFromGitRange({
        rootDir: repoDir,
        gitRange: {
          baseRef: "--not-a-ref",
          headRef,
        },
      }),
    ).toThrow("baseRef must be a normal git ref or commit SHA.");
  });
});

function createTempPluginRepo(
  options: {
    extensionId?: string;
    extraExtensionIds?: string[];
    publishToSakhaHub?: boolean;
    includeSakhaHubContract?: boolean;
  } = {},
) {
  const repoDir = makeTempRepoRoot(tempDirs, "sakha-sakhahub-release-");
  const extensionId = options.extensionId ?? "demo-plugin";
  const extensionIds = [extensionId, ...(options.extraExtensionIds ?? [])];

  writeFileSync(
    join(repoDir, "package.json"),
    JSON.stringify({ name: "sakha-test-root", type: "module" }, null, 2),
  );
  writeFileSync(join(repoDir, "pnpm-lock.yaml"), "lockfileVersion: '9.0'\n");
  for (const currentExtensionId of extensionIds) {
    mkdirSync(join(repoDir, "extensions", currentExtensionId), { recursive: true });
    writeFileSync(
      join(repoDir, "extensions", currentExtensionId, "package.json"),
      JSON.stringify(
        {
          name: `@sakha/${currentExtensionId}`,
          version: "2026.4.1",
          type: "module",
          repository: {
            type: "git",
            url: SAKHA_PLUGIN_NPM_REPOSITORY_URL,
          },
          sakha: {
            extensions: ["./index.ts"],
            ...(options.includeSakhaHubContract === false
              ? {}
              : {
                  compat: {
                    pluginApi: ">=2026.4.1",
                  },
                  build: {
                    sakhaVersion: "2026.4.1",
                  },
                }),
            install: {
              npmSpec: `@sakha/${currentExtensionId}`,
            },
            release: {
              publishToSakhaHub: options.publishToSakhaHub ?? true,
            },
          },
        },
        null,
        2,
      ),
    );
    writeFileSync(
      join(repoDir, "extensions", currentExtensionId, "index.ts"),
      `export const ${currentExtensionId.replaceAll(/[-.]/g, "_")} = 1;\n`,
    );
    writeFileSync(join(repoDir, "extensions", currentExtensionId, "README.md"), "# Demo plugin\n");
  }

  git(repoDir, ["init", "-b", "main"]);
  git(repoDir, ["add", "."]);
  git(repoDir, [
    "-c",
    "user.name=Test",
    "-c",
    "user.email=test@example.com",
    "commit",
    "-m",
    "init",
  ]);

  return repoDir;
}

function commitSharedReleaseToolingChange(repoDir: string) {
  const baseRef = git(repoDir, ["rev-parse", "HEAD"]);

  mkdirSync(join(repoDir, "scripts"), { recursive: true });
  writeFileSync(join(repoDir, "scripts", "plugin-sakhahub-publish.sh"), "#!/usr/bin/env bash\n");
  git(repoDir, ["add", "."]);
  git(repoDir, [
    "-c",
    "user.name=Test",
    "-c",
    "user.email=test@example.com",
    "commit",
    "-m",
    "shared tooling",
  ]);
  const headRef = git(repoDir, ["rev-parse", "HEAD"]);

  return { baseRef, headRef };
}

function createSakhaHubPlanFetch(config: {
  packages: Record<
    string,
    {
      status: number;
      body?: unknown;
    }
  >;
  trustedPublishers?: Record<
    string,
    {
      status: number;
      body?: unknown;
    }
  >;
  versions?: Record<string, number>;
}) {
  const requests: string[] = [];
  const fetchImpl: typeof fetch = async (input) => {
    const requestUrl =
      typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const url = new URL(requestUrl);
    requests.push(url.pathname);

    const packageMatch = url.pathname.match(/^\/api\/v1\/packages\/([^/]+)$/u);
    if (packageMatch) {
      const packageName = decodeURIComponent(packageMatch[1]);
      const packageResponse = config.packages[packageName];
      if (!packageResponse) {
        throw new Error(`Unexpected package detail request for ${packageName}`);
      }
      return new Response(JSON.stringify(packageResponse.body ?? {}), {
        status: packageResponse.status,
      });
    }

    const trustedPublisherMatch = url.pathname.match(
      /^\/api\/v1\/packages\/([^/]+)\/trusted-publisher$/u,
    );
    if (trustedPublisherMatch) {
      const packageName = decodeURIComponent(trustedPublisherMatch[1]);
      const trustedPublisherResponse = config.trustedPublishers?.[packageName];
      if (!trustedPublisherResponse) {
        throw new Error(`Unexpected trusted-publisher request for ${packageName}`);
      }
      return new Response(JSON.stringify(trustedPublisherResponse.body ?? {}), {
        status: trustedPublisherResponse.status,
      });
    }

    const versionMatch = url.pathname.match(/^\/api\/v1\/packages\/([^/]+)\/versions\/([^/]+)$/u);
    if (versionMatch) {
      const packageName = decodeURIComponent(versionMatch[1]);
      const version = decodeURIComponent(versionMatch[2]);
      const status = config.versions?.[`${packageName}@${version}`];
      if (!status) {
        throw new Error(`Unexpected version detail request for ${packageName}@${version}`);
      }
      return new Response("{}", { status });
    }

    throw new Error(`Unexpected SakhaHub request to ${url.pathname}`);
  };

  return { fetchImpl, requests };
}

function git(cwd: string, args: string[]) {
  return execFileSync("git", ["-C", cwd, ...args], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}
