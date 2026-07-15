// The `remember_discussion` tool: records a structured discussion fact (who/when/topic/
// conclusion) so it can be recalled later via query_discussions. Defaults to source
// "owner-explicit" - full agent-initiated auto-capture is a future config flag, not built here,
// since a confused local model mis-firing this into durable SQLite is a worse failure than a
// missed capture the owner can always ask for retroactively.
import { Type } from "typebox";
import { createDiscussionRecord } from "./discussion-db.js";

const RememberDiscussionSchema = Type.Object(
  {
    personName: Type.String({ description: "Who the discussion was with." }),
    discussionDate: Type.String({
      description: "ISO date (YYYY-MM-DD); use today's date if unspecified.",
    }),
    topic: Type.String({ description: "Short topic/subject of the discussion." }),
    conclusion: Type.String({ description: "What was concluded or decided." }),
  },
  { additionalProperties: false },
);

export function createRememberDiscussionTool() {
  return {
    name: "remember_discussion",
    label: "Remember Discussion",
    description:
      "Record a structured discussion fact (person, date, topic, conclusion) for later recall via query_discussions. Call this when the owner asks you to remember a discussion, or when a conversation clearly concludes with a decision worth recording.",
    parameters: RememberDiscussionSchema,
    async execute(_toolCallId: string, params: unknown) {
      const p = params as {
        personName: string;
        discussionDate: string;
        topic: string;
        conclusion: string;
      };
      const record = createDiscussionRecord({
        personName: p.personName,
        discussionDate: p.discussionDate,
        topic: p.topic,
        conclusion: p.conclusion,
        source: "owner-explicit",
      });
      const text = `Remembered discussion #${record.id} with ${record.personName} on ${record.discussionDate}: "${record.topic}" - ${record.conclusion}`;
      return { content: [{ type: "text" as const, text }], details: record };
    },
  };
}
