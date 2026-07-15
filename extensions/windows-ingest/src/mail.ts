import { runOutlookScript } from "./automation-helper.js";
import { isItemIngested, markItemIngested } from "./ingest-db.js";
// Reads the local Outlook inbox via COM automation and logs new messages into the shared
// memory-ingest markdown store (same seam sakha-memory/photos-macos use), so mail becomes
// searchable via memory_search with zero further wiring. Also exposes mail_send - gated by
// jarvis-policy's outbound third-party guard exactly like the `message` tool (see
// extensions/jarvis-policy/index.ts), so a proactive send to anyone but the owner is
// draft-only until the owner marks the "mail" channel trusted.
import { appendIngestLogEntry } from "./markdown-log.js";

type MailListItem = {
  entryId: string;
  from: string;
  subject: string;
  body: string;
  receivedIso: string;
};

export type IngestMailResult = {
  scanned: number;
  ingested: number;
  skippedAlreadyIngested: number;
};

export async function ingestRecentMail(limit: number): Promise<IngestMailResult> {
  const items = (await runOutlookScript("list-mail.ps1", [
    "-Limit",
    String(limit),
  ])) as MailListItem[];
  const result: IngestMailResult = {
    scanned: items.length,
    ingested: 0,
    skippedAlreadyIngested: 0,
  };
  for (const item of items) {
    if (isItemIngested("mail", item.entryId)) {
      result.skippedAlreadyIngested++;
      continue;
    }
    const snippet = item.body.replace(/\s+/g, " ").trim().slice(0, 300);
    appendIngestLogEntry({
      source: "mail",
      line: `- **${item.receivedIso.slice(11, 16)}** from ${item.from} — "${item.subject}": ${snippet}`,
    });
    markItemIngested("mail", item.entryId);
    result.ingested++;
  }
  return result;
}

export async function sendMail(params: {
  to: string;
  subject: string;
  body: string;
}): Promise<unknown> {
  return runOutlookScript("send-mail.ps1", [
    "-To",
    params.to,
    "-Subject",
    params.subject,
    "-Body",
    params.body,
  ]);
}
