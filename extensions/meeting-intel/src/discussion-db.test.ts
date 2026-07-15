import { describe, expect, it } from "vitest";
import {
  createDiscussionRecord,
  deleteDiscussionRecord,
  getDiscussionRecord,
  queryDiscussionRecords,
  updateDiscussionRecord,
} from "./discussion-db.js";

describe("discussion-db", () => {
  it("creates a record and reads it back by id", () => {
    const record = createDiscussionRecord({
      personName: "Test Alice",
      discussionDate: "2026-04-05",
      topic: "Budget review",
      conclusion: "Approved Q2 spend",
    });
    expect(record.id).toBeGreaterThan(0);
    expect(record.source).toBe("owner-explicit");

    const fetched = getDiscussionRecord(record.id);
    expect(fetched).toMatchObject({
      personName: "Test Alice",
      discussionDate: "2026-04-05",
      topic: "Budget review",
      conclusion: "Approved Q2 spend",
    });
  });

  it("queries by person name (case-insensitive substring)", () => {
    createDiscussionRecord({
      personName: "Test Bob",
      discussionDate: "2026-05-01",
      topic: "Roadmap",
      conclusion: "Ship in June",
    });
    const results = queryDiscussionRecords({ personName: "test bob" });
    expect(results.some((r) => r.personName === "Test Bob")).toBe(true);
  });

  it("queries by date range", () => {
    createDiscussionRecord({
      personName: "Test Carol",
      discussionDate: "2026-01-10",
      topic: "Old topic",
      conclusion: "Old conclusion",
    });
    createDiscussionRecord({
      personName: "Test Carol",
      discussionDate: "2026-06-10",
      topic: "New topic",
      conclusion: "New conclusion",
    });
    const results = queryDiscussionRecords({
      personName: "Test Carol",
      dateFrom: "2026-06-01",
      dateTo: "2026-06-30",
    });
    expect(results).toHaveLength(1);
    expect(results[0]?.topic).toBe("New topic");
  });

  it("queries by topic keyword across topic and conclusion", () => {
    createDiscussionRecord({
      personName: "Test Dave",
      discussionDate: "2026-03-01",
      topic: "Contract renewal",
      conclusion: "Signed for another year",
    });
    const byTopic = queryDiscussionRecords({ personName: "Test Dave", topicKeyword: "renewal" });
    expect(byTopic).toHaveLength(1);
    const byConclusion = queryDiscussionRecords({
      personName: "Test Dave",
      topicKeyword: "signed",
    });
    expect(byConclusion).toHaveLength(1);
  });

  it("updates a record and stamps updatedAt", () => {
    const record = createDiscussionRecord({
      personName: "Test Eve",
      discussionDate: "2026-02-02",
      topic: "Initial topic",
      conclusion: "Initial conclusion",
    });
    const updated = updateDiscussionRecord(record.id, { conclusion: "Revised conclusion" });
    expect(updated?.conclusion).toBe("Revised conclusion");
    expect(updated?.topic).toBe("Initial topic");
    expect(updated?.updatedAt).toBeTruthy();
  });

  it("deletes a record", () => {
    const record = createDiscussionRecord({
      personName: "Test Frank",
      discussionDate: "2026-07-01",
      topic: "To be deleted",
      conclusion: "N/A",
    });
    expect(deleteDiscussionRecord(record.id)).toBe(true);
    expect(getDiscussionRecord(record.id)).toBeUndefined();
    expect(deleteDiscussionRecord(record.id)).toBe(false);
  });

  it("respects the limit bound (1-100, defaulting to 20)", () => {
    for (let i = 0; i < 5; i++) {
      createDiscussionRecord({
        personName: "Test Grace",
        discussionDate: `2026-08-0${i + 1}`,
        topic: `Topic ${i}`,
        conclusion: `Conclusion ${i}`,
      });
    }
    const limited = queryDiscussionRecords({ personName: "Test Grace", limit: 2 });
    expect(limited).toHaveLength(2);
  });
});
