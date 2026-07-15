// Windows Calendar plugin entrypoint. Local-only: talks to the desktop Outlook app via COM
// automation (see src/automation-helper.ts). No network calls, no cloud dependency - mirrors
// calendar-macos's exact tool contract (same tool names/schemas) so main's tools.allow config
// needs no per-platform changes, only which platform plugin is enabled.
import { defineToolPlugin } from "sakha/plugin-sdk/tool-plugin";
import { Type } from "typebox";
import { callCalendarHelper } from "./src/automation-helper.js";

async function listCalendarEvents(days: number): Promise<unknown[]> {
  const events = (await callCalendarHelper("list-events", [String(days)])) as { start: string }[];
  return events.sort((a, b) => a.start.localeCompare(b.start));
}

export default defineToolPlugin({
  id: "calendar-windows",
  name: "Windows Calendar (Outlook)",
  description: "Read and create events in the local Outlook calendar. No network access.",
  tools: (tool) => [
    tool({
      name: "calendar_events",
      label: "List Calendar Events",
      description: "List upcoming events from the local Outlook calendar within a day range.",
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
      description: "Create a new event in the local Outlook calendar.",
      parameters: Type.Object({
        title: Type.String({ description: "Event title." }),
        startISO: Type.String({ description: "Start time, ISO 8601." }),
        endISO: Type.String({ description: "End time, ISO 8601." }),
        calendarName: Type.Optional(
          Type.String({ description: "Target calendar name. Defaults to the default calendar." }),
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
