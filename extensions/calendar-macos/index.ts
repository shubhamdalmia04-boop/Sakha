// macOS Calendar plugin entrypoint. Local-only: talks to Calendar.app via a compiled
// automation helper app (see src/automation-helper.ts). No network calls, no cloud
// dependency (jarvis-spec.md Phase 1).
import { defineToolPlugin } from "sakha/plugin-sdk/tool-plugin";
import { Type } from "typebox";
import { callCalendarHelper } from "./src/automation-helper.js";

async function listCalendarEvents(days: number): Promise<unknown[]> {
  const events = (await callCalendarHelper("list-events", [String(days)])) as { start: string }[];
  return events.sort((a, b) => a.start.localeCompare(b.start));
}

export default defineToolPlugin({
  id: "calendar-macos",
  name: "macOS Calendar",
  description: "Read and create events in the local macOS Calendar app. No network access.",
  tools: (tool) => [
    tool({
      name: "calendar_events",
      label: "List Calendar Events",
      description: "List upcoming events from the local macOS Calendar within a day range.",
      parameters: Type.Object({
        days: Type.Optional(
          Type.Integer({
            minimum: 1,
            maximum: 60,
            description: "Look-ahead window in days from now. Defaults to 7.",
          }),
        ),
      }),
      execute: async ({ days }) => listCalendarEvents(days ?? 7),
    }),
    tool({
      name: "calendar_add_event",
      label: "Add Calendar Event",
      description: "Create a new event in the local macOS Calendar.",
      parameters: Type.Object({
        title: Type.String({ description: "Event title." }),
        startISO: Type.String({ description: "Start time, ISO 8601." }),
        endISO: Type.String({ description: "End time, ISO 8601." }),
        calendarName: Type.Optional(
          Type.String({ description: "Target calendar name. Defaults to the first calendar." }),
        ),
        location: Type.Optional(Type.String({ description: "Event location." })),
      }),
      execute: async ({ title, startISO, endISO, calendarName, location }) =>
        callCalendarHelper("add-event", [
          title,
          startISO,
          endISO,
          calendarName ?? "",
          location ?? "",
        ]),
    }),
  ],
});
