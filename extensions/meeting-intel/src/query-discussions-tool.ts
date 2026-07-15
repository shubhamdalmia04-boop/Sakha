// The `query_discussions` tool: recalls previously remembered discussion facts by person, date
// range, and/or topic keyword. Read-only counterpart to remember_discussion.
import { Type } from "typebox";
import { queryDiscussionRecords } from "./discussion-db.js";

const QueryDiscussionsSchema = Type.Object(
  {
    personName: Type.Optional(
      Type.String({ description: "Filter by who the discussion was with." }),
    ),
    dateFrom: Type.Optional(
      Type.String({ description: "ISO date (YYYY-MM-DD), inclusive lower bound." }),
    ),
    dateTo: Type.Optional(
      Type.String({ description: "ISO date (YYYY-MM-DD), inclusive upper bound." }),
    ),
    topicKeyword: Type.Optional(
      Type.String({ description: "Keyword to match in topic or conclusion." }),
    ),
    limit: Type.Optional(
      Type.Integer({ minimum: 1, maximum: 100, description: "Max records to return." }),
    ),
  },
  { additionalProperties: false },
);

export function createQueryDiscussionsTool() {
  return {
    name: "query_discussions",
    label: "Query Discussions",
    description:
      "Recall previously remembered discussion records (person/date/topic/conclusion). Use this to answer questions like 'what did we conclude with X last time?' or 'remind me about my last discussion with Y'.",
    parameters: QueryDiscussionsSchema,
    async execute(_toolCallId: string, params: unknown) {
      const p = params as {
        personName?: string;
        dateFrom?: string;
        dateTo?: string;
        topicKeyword?: string;
        limit?: number;
      };
      const records = queryDiscussionRecords(p);
      if (records.length === 0) {
        return {
          content: [{ type: "text" as const, text: "No matching discussion records found." }],
          details: { records: [] },
        };
      }
      const lines = records.map(
        (r) => `#${r.id} ${r.discussionDate} with ${r.personName}: "${r.topic}" - ${r.conclusion}`,
      );
      const text = `Found ${records.length} discussion record(s):\n${lines.join("\n")}`;
      return { content: [{ type: "text" as const, text }], details: { records } };
    },
  };
}
