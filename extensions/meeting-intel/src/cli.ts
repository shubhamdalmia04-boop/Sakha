// meeting-intel plugin CLI: create/query discussion records directly, for verification without
// driving a live model turn (mirrors jarvis-policy's src/cli.ts pattern).
import type { Command } from "commander";
import { addGatewayClientOptions, callGatewayFromCli } from "sakha/plugin-sdk/gateway-runtime";
import { isRecord } from "sakha/plugin-sdk/string-coerce-runtime";

type GatewayOptions = { json?: boolean; url?: string; token?: string; timeout?: string };

async function callMeetingIntelGateway(
  method: string,
  options: GatewayOptions,
  params?: unknown,
): Promise<unknown> {
  return await callGatewayFromCli(method, options, params, {
    mode: "cli",
    scopes: ["operator.write", "operator.read"],
  });
}

function writeJson(value: unknown): void {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}

function writeLine(value: string): void {
  process.stdout.write(`${value}\n`);
}

export function registerMeetingIntelCli(params: { program: Command }): void {
  const root = params.program
    .command("meeting-intel")
    .description("Structured discussion records: who/when/topic/conclusion, with recall");

  const discussions = root.command("discussions").description("Manage discussion records");

  addGatewayClientOptions(
    discussions
      .command("add")
      .requiredOption("--person <name>", "Who the discussion was with")
      .requiredOption("--date <YYYY-MM-DD>", "Discussion date")
      .requiredOption("--topic <text>", "Short topic/subject")
      .requiredOption("--conclusion <text>", "What was concluded or decided")
      .option("--json", "Print JSON", false),
  ).action(
    async (
      options: GatewayOptions & { person: string; date: string; topic: string; conclusion: string },
    ) => {
      const result = await callMeetingIntelGateway("meeting-intel.discussions.create", options, {
        personName: options.person,
        discussionDate: options.date,
        topic: options.topic,
        conclusion: options.conclusion,
      });
      if (options.json) {
        writeJson(result);
        return;
      }
      const r = isRecord(result) && isRecord(result.record) ? result.record : {};
      writeLine(
        `Recorded discussion #${r.id} with ${r.personName} on ${r.discussionDate}: "${r.topic}" - ${r.conclusion}`,
      );
    },
  );

  addGatewayClientOptions(
    discussions
      .command("query")
      .option("--person <name>", "Filter by person")
      .option("--date-from <YYYY-MM-DD>", "Inclusive lower bound")
      .option("--date-to <YYYY-MM-DD>", "Inclusive upper bound")
      .option("--topic <keyword>", "Keyword to match in topic or conclusion")
      .option("--limit <n>", "Max records to return", "20")
      .option("--json", "Print JSON", false),
  ).action(
    async (
      options: GatewayOptions & {
        person?: string;
        dateFrom?: string;
        dateTo?: string;
        topic?: string;
        limit?: string;
      },
    ) => {
      const result = await callMeetingIntelGateway("meeting-intel.discussions.query", options, {
        personName: options.person,
        dateFrom: options.dateFrom,
        dateTo: options.dateTo,
        topicKeyword: options.topic,
        limit: options.limit ? Number(options.limit) : undefined,
      });
      if (options.json) {
        writeJson(result);
        return;
      }
      const records = isRecord(result) && Array.isArray(result.records) ? result.records : [];
      if (records.length === 0) {
        writeLine("no matching discussion records");
        return;
      }
      for (const rec of records) {
        if (!isRecord(rec)) {
          continue;
        }
        writeLine(
          `#${rec.id} ${rec.discussionDate} with ${rec.personName}: "${rec.topic}" - ${rec.conclusion}`,
        );
      }
    },
  );

  const translationConsent = root
    .command("translation-consent")
    .description(
      "Control the OpenAI cloud exception for live meeting translation (off by default)",
    );

  addGatewayClientOptions(
    translationConsent
      .command("status")
      .description("Show current consent state")
      .option("--json", "Print JSON", false),
  ).action(async (options: GatewayOptions) => {
    const result = await callMeetingIntelGateway("meeting-intel.translation-consent.get", options);
    if (options.json) {
      writeJson(result);
      return;
    }
    const enabled = isRecord(result) && result.enabled === true;
    writeLine(
      enabled
        ? "meeting translation: enabled (OpenAI used for live transcribe+translate only)"
        : "meeting translation: disabled",
    );
  });

  addGatewayClientOptions(
    translationConsent
      .command("set")
      .argument("<on|off>", "on = allow live meeting translation via OpenAI, off = disabled")
      .option("--json", "Print JSON", false),
  ).action(async (onOff: string, options: GatewayOptions) => {
    const enabled = onOff === "on";
    if (!enabled && onOff !== "off") {
      throw new Error('expected "on" or "off"');
    }
    const result = await callMeetingIntelGateway("meeting-intel.translation-consent.set", options, {
      enabled,
    });
    if (options.json) {
      writeJson(result);
      return;
    }
    writeLine(enabled ? "meeting translation enabled." : "meeting translation disabled.");
  });
}
