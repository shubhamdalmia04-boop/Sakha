// Verifies marketplace feed and source profile config parsing.
import { describe, expect, it } from "vitest";
import { SakhaSchema } from "./zod-schema.js";

function expectMarketplacesConfig(value: unknown) {
  const result = SakhaSchema.safeParse(value);
  if (!result.success) {
    throw new Error(JSON.stringify(result.error.issues, null, 2));
  }
  return result.data.marketplaces;
}

describe("SakhaSchema marketplaces config", () => {
  it("accepts hosted feed and local source profiles", () => {
    const marketplaces = expectMarketplacesConfig({
      marketplaces: {
        feeds: {
          "sakhahub-public": {
            url: "https://sakhahub.ai/v1/feeds/plugins",
            verification: { mode: "unsigned" },
          },
          acme: {
            url: "https://packages.acme.example/sakha/feed",
            verification: { mode: "unsigned" },
          },
        },
        sources: {
          "public-sakhahub": { type: "sakhahub" },
          "public-npm": { type: "npm" },
          "acme-npm": { type: "npm" },
          "acme-sakhahub": { type: "sakhahub" },
          "acme-git": { type: "git" },
        },
      },
    });

    expect(marketplaces?.feeds?.acme.url).toBe("https://packages.acme.example/sakha/feed");
    expect(marketplaces?.sources?.["acme-git"].type).toBe("git");
  });

  it.each([
    "http://packages.acme.example/sakha/feed",
    "https://token@packages.acme.example/sakha/feed",
    "https://user:pass@packages.acme.example/sakha/feed",
    "https://packages.acme.example/sakha/feed?token=secret",
    "https://packages.acme.example/sakha/feed#access-token",
    "not a url",
  ])("rejects invalid or auth-bearing hosted feed URL %s without throwing", (url) => {
    expect(() =>
      SakhaSchema.safeParse({
        marketplaces: {
          feeds: { acme: { url } },
        },
      }),
    ).not.toThrow();
    const result = SakhaSchema.safeParse({
      marketplaces: {
        feeds: { acme: { url } },
      },
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.map((issue) => issue.path.join("."))).toContain(
        "marketplaces.feeds.acme.url",
      );
    }
  });

  it("rejects refresh, auth, and signed verification until loader enforcement exists", () => {
    expect(
      SakhaSchema.safeParse({
        marketplaces: {
          feeds: {
            acme: {
              url: "https://packages.acme.example/sakha/feed",
              auth: { scheme: "bearer", secret: "token" },
            },
          },
        },
      }).success,
    ).toBe(false);
    expect(
      SakhaSchema.safeParse({
        marketplaces: {
          feeds: {
            acme: {
              url: "https://packages.acme.example/sakha/feed",
              refresh: { onStartup: "if-stale" },
            },
          },
        },
      }).success,
    ).toBe(false);
    expect(
      SakhaSchema.safeParse({
        marketplaces: {
          feeds: {
            acme: {
              url: "https://packages.acme.example/sakha/feed",
              verification: { mode: "signed" },
            },
          },
        },
      }).success,
    ).toBe(false);
  });

  it("rejects unknown source profile types", () => {
    const result = SakhaSchema.safeParse({
      marketplaces: {
        sources: { acme: { type: "container" } },
      },
    });

    expect(result.success).toBe(false);
  });

  it("rejects source endpoints until installer resolution can enforce them", () => {
    const result = SakhaSchema.safeParse({
      marketplaces: {
        sources: {
          "acme-npm": { type: "npm", registry: "https://packages.acme.example/npm/" },
          "acme-sakhahub": { type: "sakhahub", baseUrl: "https://packages.acme.example/sakhahub/" },
        },
      },
    });

    expect(result.success).toBe(false);
  });
});
