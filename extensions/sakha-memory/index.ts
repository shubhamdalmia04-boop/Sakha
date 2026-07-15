// Sakha memory ingestion plugin entrypoint (jarvis-spec.md Phase 9): observes channel message
// hooks and logs conversation turns as structured Markdown for memory_search recall. Starts
// with WhatsApp (already the only live messaging channel); other channels can log through the
// same appendChannelLogEntry helper once they're wired up.
import { definePluginEntry } from "sakha/plugin-sdk/plugin-entry";
import { appendChannelLogEntry } from "./src/channel-log.js";

const LOGGED_CHANNELS = new Set(["whatsapp"]);

export default definePluginEntry({
  id: "sakha-memory",
  name: "Sakha Memory Ingestion",
  description:
    "Logs channel conversations as structured Markdown notes under ~/.sakha/memory-ingest for memory_search recall.",
  register(api) {
    api.on(
      "message_received",
      (event, ctx) => {
        if (!LOGGED_CHANNELS.has(ctx.channelId)) {
          return;
        }
        appendChannelLogEntry({
          channelId: ctx.channelId,
          direction: "inbound",
          counterpart: event.from,
          content: event.content,
          timestampMs: event.timestamp,
        });
      },
      { priority: 1000 },
    );

    api.on(
      "message_sent",
      (event, ctx) => {
        if (!LOGGED_CHANNELS.has(ctx.channelId) || !event.success) {
          return;
        }
        appendChannelLogEntry({
          channelId: ctx.channelId,
          direction: "outbound",
          counterpart: event.to,
          content: event.content,
        });
      },
      { priority: 1000 },
    );
  },
});
