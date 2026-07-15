import { describe, expect, it } from "vitest";
import { createDiscussionRecord, listKnownPersonNames } from "./discussion-db.js";

describe("discussion-db listKnownPersonNames", () => {
  it("returns distinct, sorted person names", () => {
    createDiscussionRecord({
      personName: "Zed Person",
      discussionDate: "2026-01-01",
      topic: "t",
      conclusion: "c",
    });
    createDiscussionRecord({
      personName: "Amy Person",
      discussionDate: "2026-01-02",
      topic: "t2",
      conclusion: "c2",
    });
    createDiscussionRecord({
      personName: "Amy Person",
      discussionDate: "2026-01-03",
      topic: "t3",
      conclusion: "c3",
    });
    const names = listKnownPersonNames();
    const zedIndex = names.indexOf("Zed Person");
    const amyIndex = names.indexOf("Amy Person");
    expect(zedIndex).toBeGreaterThan(-1);
    expect(amyIndex).toBeGreaterThan(-1);
    expect(amyIndex).toBeLessThan(zedIndex);
    expect(names.filter((n) => n === "Amy Person")).toHaveLength(1);
  });
});
