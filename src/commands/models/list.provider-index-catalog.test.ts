// Model provider index catalog tests cover model list catalog indexing and provider grouping.
import { describe, expect, it } from "vitest";
import type { SakhaConfig } from "../../config/types.sakha.js";
import { loadProviderIndexCatalogRowsForList } from "./list.provider-index-catalog.js";

const baseConfig = {} satisfies SakhaConfig;

describe("loadProviderIndexCatalogRowsForList", () => {
  it("returns provider-index preview rows when the provider plugin is enabled", () => {
    expect(
      loadProviderIndexCatalogRowsForList({
        cfg: baseConfig,
        providerFilter: "moonshot",
      }).map((row) => row.ref),
    ).toEqual(["moonshot/kimi-k2.6", "moonshot/kimi-k2.7-code"]);
  });

  it("returns all enabled provider-index preview rows without a provider filter", () => {
    const refs = loadProviderIndexCatalogRowsForList({
      cfg: baseConfig,
    }).map((row) => row.ref);
    expect(refs).toEqual([
      "deepseek/deepseek-chat",
      "deepseek/deepseek-reasoner",
      "moonshot/kimi-k2.6",
      "moonshot/kimi-k2.7-code",
    ]);
  });

  it("suppresses provider-index preview rows when the provider plugin is disabled", () => {
    expect(
      loadProviderIndexCatalogRowsForList({
        cfg: {
          plugins: {
            entries: {
              moonshot: { enabled: false },
            },
          },
        },
        providerFilter: "moonshot",
      }),
    ).toStrictEqual([]);
  });
});
