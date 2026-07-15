import type { GatewayRequestHandlerOptions } from "sakha/plugin-sdk/gateway-runtime";
// Meeting Intelligence plugin entrypoint: structured discussion records (person/date/topic/
// conclusion) recalled via remember_discussion/query_discussions. Deliberately a separate plugin
// from jarvis-policy - jarvis-policy's charter is policy/audit/lockdown, this is a distinct
// product surface (a memory feature), matching the project's "one plugin, one concern" pattern.
// Foundation for a future proactive pre-meeting-recap feature (person-name index is schema-ready
// for that; the recap feature itself is a separate, not-yet-built pass).
import { definePluginEntry } from "sakha/plugin-sdk/plugin-entry";
import { registerMeetingIntelCli } from "./src/cli.js";
import {
  resolveCronServiceFromGatewayContext,
  type CronServiceLike,
} from "./src/cron-service-like.js";
import { createDiscussionRecord, queryDiscussionRecords } from "./src/discussion-db.js";
import { ensureMeetingScanCronJob } from "./src/meeting-scan-cron.js";
import { createQueryDiscussionsTool } from "./src/query-discussions-tool.js";
import { createRememberDiscussionTool } from "./src/remember-discussion-tool.js";
import { createScheduleMeetingRecapTool } from "./src/schedule-meeting-recap-tool.js";
import {
  isMeetingTranslationEnabled,
  setMeetingTranslationEnabled,
} from "./src/translation-consent-db.js";
import {
  appendTranslationAudio,
  closeTranslationSession,
  createTranslationSession,
} from "./src/translation-session.js";
import {
  appendWhisperAudio,
  closeWhisperSession,
  createWhisperSession,
} from "./src/whisper-session.js";

function sendError(respond: GatewayRequestHandlerOptions["respond"], err: unknown): void {
  respond(false, undefined, {
    code: "INTERNAL",
    message: err instanceof Error ? err.message : String(err),
  });
}

/** Parses a "channel:identifier" owner-contact entry (e.g. "whatsapp:+15555550100") from
 * commands.ownerAllowFrom into the shape cron's delivery.announce needs. Reused as the default
 * recipient for proactive recap delivery since there's no live inbound channel context to reply
 * within for an isolated cron-fired turn. */
function parseOwnerChannelEntry(entry: string): { channel: string; to: string } | null {
  const idx = entry.indexOf(":");
  if (idx <= 0) {
    return null;
  }
  const channel = entry.slice(0, idx).trim();
  const to = entry.slice(idx + 1).trim();
  return channel && to ? { channel, to } : null;
}

function resolveOwnerChannel(cfg: { commands?: { ownerAllowFrom?: Array<string | number> } }): {
  channel: string;
  to: string;
} | null {
  const entries = cfg.commands?.ownerAllowFrom ?? [];
  for (const entry of entries) {
    const parsed = parseOwnerChannelEntry(String(entry));
    if (parsed) {
      return parsed;
    }
  }
  return null;
}

export default definePluginEntry({
  id: "meeting-intel",
  name: "Meeting Intelligence",
  description:
    "Structured discussion records (person/date/topic/conclusion) with recall via remember_discussion/query_discussions.",
  register(api) {
    // Gateway methods let the CLI (and any future UI) create/query discussion records directly,
    // without going through a live model turn - same pattern as jarvis-policy's agent-proposals.
    api.registerGatewayMethod(
      "meeting-intel.discussions.create",
      ({ params, respond }: GatewayRequestHandlerOptions) => {
        try {
          const personName = typeof params.personName === "string" ? params.personName : "";
          const discussionDate =
            typeof params.discussionDate === "string" ? params.discussionDate : "";
          const topic = typeof params.topic === "string" ? params.topic : "";
          const conclusion = typeof params.conclusion === "string" ? params.conclusion : "";
          if (!personName || !discussionDate || !topic || !conclusion) {
            respond(false, undefined, {
              code: "INVALID_REQUEST",
              message: "personName, discussionDate, topic, and conclusion are all required",
            });
            return;
          }
          const record = createDiscussionRecord({ personName, discussionDate, topic, conclusion });
          respond(true, { record });
        } catch (err) {
          sendError(respond, err);
        }
      },
      { scope: "operator.write" },
    );

    api.registerGatewayMethod(
      "meeting-intel.discussions.query",
      ({ params, respond }: GatewayRequestHandlerOptions) => {
        try {
          const records = queryDiscussionRecords({
            personName: typeof params.personName === "string" ? params.personName : undefined,
            dateFrom: typeof params.dateFrom === "string" ? params.dateFrom : undefined,
            dateTo: typeof params.dateTo === "string" ? params.dateTo : undefined,
            topicKeyword: typeof params.topicKeyword === "string" ? params.topicKeyword : undefined,
            limit: typeof params.limit === "number" ? params.limit : undefined,
          });
          respond(true, { records });
        } catch (err) {
          sendError(respond, err);
        }
      },
      { scope: "operator.read" },
    );

    api.registerTool(createRememberDiscussionTool());
    api.registerTool(createQueryDiscussionsTool());

    // Proactive pre-meeting recap (Phase 4): the periodic scan and schedule_meeting_recap both
    // need the real CronService, only reachable via getCron() on the context passed to
    // "gateway_start" (mirrors extensions/memory-core/src/dreaming.ts's own capture pattern).
    let cronService: CronServiceLike | null = null;
    const ownerChannel = resolveOwnerChannel(api.config);

    if (ownerChannel) {
      api.registerTool(
        createScheduleMeetingRecapTool({ getCron: () => cronService, ownerChannel }),
      );
    } else {
      api.logger.warn(
        "meeting-intel: no commands.ownerAllowFrom entry found, schedule_meeting_recap and the periodic scan are disabled (no delivery target)",
      );
    }

    api.on("gateway_start", async (_event, ctx) => {
      cronService = resolveCronServiceFromGatewayContext(ctx as { getCron?: () => unknown });
      if (!cronService || !ownerChannel) {
        return;
      }
      try {
        await ensureMeetingScanCronJob(cronService);
      } catch (err) {
        api.logger.error(
          `meeting-intel: failed to register periodic scan cron job: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    });

    // Live meeting translation (Phase 3): consent toggle + realtime session RPCs, mirroring
    // Talk's talk.session.* shape (direct client<->gateway sessions, not agent-tool-driven).
    api.registerGatewayMethod(
      "meeting-intel.translation-consent.get",
      ({ respond }: GatewayRequestHandlerOptions) => {
        respond(true, { enabled: isMeetingTranslationEnabled() });
      },
      { scope: "operator.read" },
    );

    api.registerGatewayMethod(
      "meeting-intel.translation-consent.set",
      ({ params, respond }: GatewayRequestHandlerOptions) => {
        respond(true, setMeetingTranslationEnabled(params.enabled === true));
      },
      { scope: "operator.write" },
    );

    api.registerGatewayMethod(
      "meeting-intel.translation.session.create",
      (opts: GatewayRequestHandlerOptions) => {
        const result = createTranslationSession({
          api,
          connId: opts.client?.connId,
          context: opts.context,
          sourceLanguageHint:
            typeof opts.params.sourceLanguageHint === "string"
              ? opts.params.sourceLanguageHint
              : undefined,
          targetLanguage:
            typeof opts.params.targetLanguage === "string" ? opts.params.targetLanguage : undefined,
        });
        if ("error" in result) {
          opts.respond(false, undefined, { code: "INVALID_REQUEST", message: result.error });
          return;
        }
        opts.respond(true, result);
      },
      { scope: "operator.write" },
    );

    api.registerGatewayMethod(
      "meeting-intel.translation.session.appendAudio",
      ({ params, respond }: GatewayRequestHandlerOptions) => {
        const sessionId = typeof params.sessionId === "string" ? params.sessionId : "";
        const audioBase64 = typeof params.audioBase64 === "string" ? params.audioBase64 : "";
        if (!sessionId || !audioBase64) {
          respond(false, undefined, {
            code: "INVALID_REQUEST",
            message: "sessionId and audioBase64 are required",
          });
          return;
        }
        const result = appendTranslationAudio(sessionId, audioBase64);
        if (!result.ok) {
          respond(false, undefined, {
            code: "NOT_FOUND",
            message: result.error ?? "session not found",
          });
          return;
        }
        respond(true, { ok: true });
      },
      { scope: "operator.write" },
    );

    api.registerGatewayMethod(
      "meeting-intel.translation.session.close",
      ({ params, respond }: GatewayRequestHandlerOptions) => {
        const sessionId = typeof params.sessionId === "string" ? params.sessionId : "";
        if (!sessionId) {
          respond(false, undefined, { code: "INVALID_REQUEST", message: "sessionId is required" });
          return;
        }
        closeTranslationSession({
          api,
          sessionId,
          personName: typeof params.personName === "string" ? params.personName : undefined,
          discussionDate:
            typeof params.discussionDate === "string" ? params.discussionDate : undefined,
        })
          .then((result) => {
            if ("error" in result) {
              respond(false, undefined, { code: "INVALID_REQUEST", message: result.error });
              return;
            }
            respond(true, result);
          })
          .catch((err: unknown) => sendError(respond, err));
      },
      { scope: "operator.write" },
    );

    // Real-time meeting-whisper: same session shape as translation above, reuses the same
    // live-audio consent flag, but reacts to segments instead of translating them (see
    // src/whisper-session.ts for the "Sakha" wake-command and person/topic reminder logic).
    api.registerGatewayMethod(
      "meeting-intel.whisper.session.create",
      (opts: GatewayRequestHandlerOptions) => {
        const wakeWords = Array.isArray(opts.params.wakeWords)
          ? opts.params.wakeWords.filter((w): w is string => typeof w === "string")
          : undefined;
        const result = createWhisperSession({
          api,
          connId: opts.client?.connId,
          context: opts.context,
          wakeWords,
        });
        if ("error" in result) {
          opts.respond(false, undefined, { code: "INVALID_REQUEST", message: result.error });
          return;
        }
        opts.respond(true, result);
      },
      { scope: "operator.write" },
    );

    api.registerGatewayMethod(
      "meeting-intel.whisper.session.appendAudio",
      ({ params, respond }: GatewayRequestHandlerOptions) => {
        const sessionId = typeof params.sessionId === "string" ? params.sessionId : "";
        const audioBase64 = typeof params.audioBase64 === "string" ? params.audioBase64 : "";
        if (!sessionId || !audioBase64) {
          respond(false, undefined, {
            code: "INVALID_REQUEST",
            message: "sessionId and audioBase64 are required",
          });
          return;
        }
        const result = appendWhisperAudio(sessionId, audioBase64);
        if (!result.ok) {
          respond(false, undefined, {
            code: "NOT_FOUND",
            message: result.error ?? "session not found",
          });
          return;
        }
        respond(true, { ok: true });
      },
      { scope: "operator.write" },
    );

    api.registerGatewayMethod(
      "meeting-intel.whisper.session.close",
      ({ params, respond }: GatewayRequestHandlerOptions) => {
        const sessionId = typeof params.sessionId === "string" ? params.sessionId : "";
        if (!sessionId) {
          respond(false, undefined, { code: "INVALID_REQUEST", message: "sessionId is required" });
          return;
        }
        closeWhisperSession({
          api,
          sessionId,
          personName: typeof params.personName === "string" ? params.personName : undefined,
          discussionDate:
            typeof params.discussionDate === "string" ? params.discussionDate : undefined,
        })
          .then((result) => {
            if ("error" in result) {
              respond(false, undefined, { code: "INVALID_REQUEST", message: result.error });
              return;
            }
            respond(true, result);
          })
          .catch((err: unknown) => sendError(respond, err));
      },
      { scope: "operator.write" },
    );

    api.registerCli(
      async ({ program }) => {
        registerMeetingIntelCli({ program });
      },
      {
        commands: ["meeting-intel"],
        descriptors: [
          {
            name: "meeting-intel",
            description: "Structured discussion records: who/when/topic/conclusion, with recall",
            hasSubcommands: true,
          },
        ],
      },
    );
  },
});
