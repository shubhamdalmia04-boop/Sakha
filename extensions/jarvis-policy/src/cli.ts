// Jarvis policy plugin CLI: master lockdown control and audit log viewing (jarvis-spec.md Phase 5).
import fs from "node:fs";
import type { Command } from "commander";
import { formatErrorMessage } from "sakha/plugin-sdk/error-runtime";
import { addGatewayClientOptions, callGatewayFromCli } from "sakha/plugin-sdk/gateway-runtime";
import { isRecord } from "sakha/plugin-sdk/string-coerce-runtime";
import { writeManifest } from "./manifest.js";

type JsonOptions = { json?: boolean };
type GatewayOptions = JsonOptions & { url?: string; token?: string; timeout?: string };
type LockdownOnOptions = GatewayOptions & { reason?: string };

// config.* and agents.* gateway methods need admin scope (config.* is a reserved namespace
// that always normalizes to operator.admin regardless of what's requested; agents.create
// mutates the agent roster, same trust tier). The lockdown/channel-trust commands above only
// touch jarvis-policy's own methods, which are fine at write+read - kept separate here so this
// higher-privilege path is easy to spot.
async function callAdminGateway(
  method: string,
  options: GatewayOptions,
  params?: unknown,
): Promise<unknown> {
  return await callGatewayFromCli(method, options, params, {
    mode: "cli",
    scopes: ["operator.admin", "operator.write", "operator.read"],
  });
}

function writeJson(value: unknown): void {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}

function writeLine(value: string): void {
  process.stdout.write(`${value}\n`);
}

async function callJarvisPolicyGateway(
  method: string,
  options: GatewayOptions,
  params?: unknown,
): Promise<unknown> {
  return await callGatewayFromCli(method, options, params, {
    mode: "cli",
    scopes: ["operator.write", "operator.read"],
  });
}

/** Best-effort halt of every currently active agent run; failures for one session do not stop the rest. */
async function abortAllActiveSessions(
  options: GatewayOptions,
): Promise<{ aborted: string[]; failed: string[] }> {
  const aborted: string[] = [];
  const failed: string[] = [];
  const listResult = await callJarvisPolicyGateway("sessions.list", options, {});
  const sessions =
    isRecord(listResult) && Array.isArray(listResult.sessions) ? listResult.sessions : [];
  for (const session of sessions) {
    if (!isRecord(session) || session.hasActiveRun !== true || typeof session.key !== "string") {
      continue;
    }
    try {
      await callJarvisPolicyGateway("sessions.abort", options, { key: session.key });
      aborted.push(session.key);
    } catch (error) {
      failed.push(`${session.key}: ${formatErrorMessage(error)}`);
    }
  }
  return { aborted, failed };
}

export function registerJarvisPolicyCli(params: { program: Command }): void {
  const root = params.program
    .command("jarvis-policy")
    .description("Master lockdown control and policy audit log (jarvis-spec.md Phase 5)");

  const lockdown = root.command("lockdown").description("Engage or release the master lockdown");

  addGatewayClientOptions(
    lockdown
      .command("status")
      .description("Show current lockdown state")
      .option("--json", "Print JSON", false),
  ).action(async (options: GatewayOptions) => {
    const state = await callJarvisPolicyGateway("jarvis-policy.lockdown.get", options);
    if (options.json) {
      writeJson(state);
      return;
    }
    const s = isRecord(state) ? state : {};
    writeLine(
      s.enabled
        ? `LOCKDOWN ENGAGED (since ${s.engagedAt}, reason: ${s.reason ?? "none"})`
        : "lockdown: off",
    );
  });

  addGatewayClientOptions(
    lockdown
      .command("on")
      .description(
        "Engage master lockdown: blocks all future tool calls and halts active agent runs",
      )
      .option("--reason <text>", "Why lockdown was engaged")
      .option("--json", "Print JSON", false),
  ).action(async (options: LockdownOnOptions) => {
    const state = await callJarvisPolicyGateway("jarvis-policy.lockdown.set", options, {
      enabled: true,
      reason: options.reason,
    });
    const { aborted, failed } = await abortAllActiveSessions(options);
    if (options.json) {
      writeJson({ state, aborted, failed });
      return;
    }
    writeLine("LOCKDOWN ENGAGED. All future tool calls will be blocked.");
    writeLine(
      `halted ${aborted.length} active run(s)${failed.length > 0 ? `, ${failed.length} failed` : ""}.`,
    );
    for (const failure of failed) {
      writeLine(`  failed: ${failure}`);
    }
  });

  addGatewayClientOptions(
    lockdown
      .command("off")
      .description("Release master lockdown")
      .option("--json", "Print JSON", false),
  ).action(async (options: GatewayOptions) => {
    const state = await callJarvisPolicyGateway("jarvis-policy.lockdown.set", options, {
      enabled: false,
    });
    if (options.json) {
      writeJson(state);
      return;
    }
    writeLine("lockdown released.");
  });

  addGatewayClientOptions(
    root
      .command("audit")
      .description("Show recent policy decisions from the append-only audit log")
      .option("--agent <id>", "Filter to one agent id")
      .option("--limit <n>", "Max rows to show", "50")
      .option("--json", "Print JSON", false),
  ).action(async (options: GatewayOptions & { agent?: string; limit?: string }) => {
    const result = await callJarvisPolicyGateway("jarvis-policy.audit.list", options, {
      agentId: options.agent,
      limit: options.limit ? Number(options.limit) : undefined,
    });
    if (options.json) {
      writeJson(result);
      return;
    }
    const rows = isRecord(result) && Array.isArray(result.decisions) ? result.decisions : [];
    for (const row of rows) {
      if (!isRecord(row)) {
        continue;
      }
      writeLine(
        `${row.ts}  ${String(row.decision).padEnd(5)}  ${row.agentId}  ${row.eventType}${row.toolName ? `:${row.toolName}` : ""}  ${row.reason}`,
      );
    }
  });

  const channelTrust = root
    .command("channel-trust")
    .description(
      "Control draft-only-until-trusted outbound sending per channel (jarvis-spec.md Phase 7)",
    );

  addGatewayClientOptions(
    channelTrust
      .command("list")
      .description("Show trust state for every channel")
      .option("--json", "Print JSON", false),
  ).action(async (options: GatewayOptions) => {
    const result = await callJarvisPolicyGateway("jarvis-policy.channel-trust.list", options);
    if (options.json) {
      writeJson(result);
      return;
    }
    const channels = isRecord(result) && Array.isArray(result.channels) ? result.channels : [];
    if (channels.length === 0) {
      writeLine(
        "no channels have been explicitly trusted or untrusted yet (all default to draft-only for third parties)",
      );
      return;
    }
    for (const entry of channels) {
      if (!isRecord(entry)) {
        continue;
      }
      writeLine(
        `${entry.channel}: ${entry.trusted ? "trusted (third-party sends allowed)" : "draft-only"}`,
      );
    }
  });

  addGatewayClientOptions(
    channelTrust
      .command("set")
      .argument("<channel>", "Channel id, e.g. whatsapp")
      .argument("<on|off>", "on = allow third-party sends, off = draft-only")
      .option("--json", "Print JSON", false),
  ).action(async (channel: string, onOff: string, options: GatewayOptions) => {
    const trusted = onOff === "on";
    if (!trusted && onOff !== "off") {
      throw new Error('expected "on" or "off"');
    }
    const state = await callJarvisPolicyGateway("jarvis-policy.channel-trust.set", options, {
      channel,
      trusted,
    });
    if (options.json) {
      writeJson(state);
      return;
    }
    writeLine(
      trusted
        ? `${channel}: now trusted - Sakha can send to third parties on this channel without approval.`
        : `${channel}: reset to draft-only - third-party sends will be blocked until trusted again.`,
    );
  });

  const staging = root
    .command("staging")
    .description(
      "Control staging mode: force message tool sends to dry-run for a given agent (jarvis-spec.md Phase 8)",
    );

  addGatewayClientOptions(
    staging
      .command("list")
      .description("Show staging state for every agent with a manifest")
      .option("--json", "Print JSON", false),
  ).action(async (options: GatewayOptions) => {
    const result = await callJarvisPolicyGateway("jarvis-policy.staging.list", options);
    if (options.json) {
      writeJson(result);
      return;
    }
    const entries = isRecord(result) && Array.isArray(result.agents) ? result.agents : [];
    if (entries.length === 0) {
      writeLine("no agent manifests on file yet");
      return;
    }
    for (const entry of entries) {
      if (!isRecord(entry)) {
        continue;
      }
      writeLine(
        `${entry.agentId}: ${entry.staging ? "staging (sends forced to dry-run)" : "live"}`,
      );
    }
  });

  addGatewayClientOptions(
    staging
      .command("set")
      .argument("<agentId>", "Agent id")
      .argument("<on|off>", "on = force message sends to dry-run, off = live")
      .option("--json", "Print JSON", false),
  ).action(async (agentId: string, onOff: string, options: GatewayOptions) => {
    const stagingOn = onOff === "on";
    if (!stagingOn && onOff !== "off") {
      throw new Error('expected "on" or "off"');
    }
    const state = await callJarvisPolicyGateway("jarvis-policy.staging.set", options, {
      agentId,
      staging: stagingOn,
    });
    if (options.json) {
      writeJson(state);
      return;
    }
    writeLine(
      stagingOn
        ? `${agentId}: now in staging - message tool sends are forced to dry-run.`
        : `${agentId}: promoted to live - message tool sends will go through normally.`,
    );
  });

  const ingestionHalt = root
    .command("ingestion-halt")
    .description(
      "Narrow halt for the content-scan quarantine pipeline - separate from master lockdown, only pauses content ingestion",
    );

  addGatewayClientOptions(
    ingestionHalt
      .command("status")
      .description("Show current ingestion-halt state")
      .option("--json", "Print JSON", false),
  ).action(async (options: GatewayOptions) => {
    const state = await callJarvisPolicyGateway("jarvis-policy.ingestion-halt.get", options);
    if (options.json) {
      writeJson(state);
      return;
    }
    const s = isRecord(state) ? state : {};
    writeLine(
      s.enabled
        ? `INGESTION HALTED (since ${s.engagedAt}, source: ${s.source}, quarantined: ${s.quarantinedFile})`
        : "ingestion-halt: off",
    );
  });

  addGatewayClientOptions(
    ingestionHalt
      .command("clear")
      .description("Clear the ingestion halt after manual review")
      .option("--json", "Print JSON", false),
  ).action(async (options: GatewayOptions) => {
    const state = await callJarvisPolicyGateway("jarvis-policy.ingestion-halt.clear", options);
    if (options.json) {
      writeJson(state);
      return;
    }
    writeLine("ingestion-halt cleared.");
  });

  const visionConsent = root
    .command("vision-consent")
    .description(
      'Control the OpenAI cloud exception for camera/photo "what is this" answers (off by default)',
    );

  addGatewayClientOptions(
    visionConsent
      .command("status")
      .description("Show current consent state")
      .option("--json", "Print JSON", false),
  ).action(async (options: GatewayOptions) => {
    const state = await callJarvisPolicyGateway("jarvis-policy.vision-consent.get", options);
    if (options.json) {
      writeJson(state);
      return;
    }
    const enabled = isRecord(state) && state.enabled === true;
    writeLine(
      enabled
        ? "vision cloud: enabled (OpenAI used for camera/photo answers only)"
        : "vision cloud: disabled (local Ollama)",
    );
  });

  addGatewayClientOptions(
    visionConsent
      .command("set")
      .argument("<on|off>", "on = use OpenAI for image answers, off = local Ollama")
      .option("--json", "Print JSON", false),
  ).action(async (onOff: string, options: GatewayOptions) => {
    const enabled = onOff === "on";
    if (!enabled && onOff !== "off") {
      throw new Error('expected "on" or "off"');
    }
    // config.patch is core-owned (admin scope); jarvis-policy cannot call it internally
    // (plugin boundary), so this CLI orchestrates both steps in sequence, same pattern as
    // agent-proposals approve.
    const currentConfig = await callAdminGateway("config.get", options);
    const baseHash =
      isRecord(currentConfig) && typeof currentConfig.hash === "string"
        ? currentConfig.hash
        : undefined;
    const imageModel = enabled ? "openai/gpt-5.5" : "ollama/llava:7b";
    await callAdminGateway("config.patch", options, {
      raw: JSON.stringify({ agents: { defaults: { imageModel } } }),
      baseHash,
      note: `jarvis-policy vision-consent set ${onOff}: agents.defaults.imageModel -> ${imageModel}`,
    });
    const state = await callJarvisPolicyGateway("jarvis-policy.vision-consent.set", options, {
      enabled,
    });
    if (options.json) {
      writeJson(state);
      return;
    }
    writeLine(
      enabled
        ? `vision cloud enabled - agents.defaults.imageModel set to ${imageModel}.`
        : `vision cloud disabled - agents.defaults.imageModel reverted to ${imageModel}.`,
    );
  });

  addGatewayClientOptions(
    root
      .command("quarantine-list")
      .description("List quarantined content files awaiting manual review/deletion")
      .option("--json", "Print JSON", false),
  ).action(async (options: GatewayOptions) => {
    const result = await callJarvisPolicyGateway("jarvis-policy.quarantine.list", options);
    if (options.json) {
      writeJson(result);
      return;
    }
    const files = isRecord(result) && Array.isArray(result.files) ? result.files : [];
    if (files.length === 0) {
      writeLine("no quarantined files");
      return;
    }
    for (const file of files) {
      if (!isRecord(file)) {
        continue;
      }
      writeLine(`${file.source}/${file.itemId}: ${file.path}`);
    }
  });

  const contentScan = root
    .command("content-scan")
    .description("Isolated content ingestion + zero-tool scan + quarantine pipeline");

  addGatewayClientOptions(
    contentScan
      .command("test")
      .description(
        "Scan a piece of content through the pipeline directly, without a content-source plugin",
      )
      .requiredOption("--source <id>", 'Content-source id, e.g. "test"')
      .option("--file <path>", "Read content from a file")
      .option("--text <text>", "Inline content text")
      .option("--json", "Print JSON", false),
  ).action(async (options: GatewayOptions & { source: string; file?: string; text?: string }) => {
    const content = options.file ? fs.readFileSync(options.file, "utf8") : (options.text ?? "");
    if (!content) {
      throw new Error("provide --file or --text");
    }
    const result = await callJarvisPolicyGateway("jarvis-policy.content-scan.test", options, {
      source: options.source,
      content,
    });
    if (options.json) {
      writeJson(result);
      return;
    }
    const r = isRecord(result) ? result : {};
    const inner = isRecord(r.result) ? r.result : {};
    writeLine(`itemId: ${r.itemId}`);
    writeLine(`verdict: ${inner.verdict}`);
    if (inner.destPath) {
      writeLine(`destPath: ${inner.destPath}`);
    }
    if (inner.quarantinePath) {
      writeLine(`quarantinePath: ${inner.quarantinePath}`);
    }
  });

  const agentProposals = root
    .command("agent-proposals")
    .description(
      "Review and approve self-drafted sub-agent specs (jarvis-spec.md Phase 7 Agent Factory)",
    );

  addGatewayClientOptions(
    agentProposals
      .command("list")
      .description("Show pending (and past) agent proposals")
      .option("--status <status>", "Filter: pending | approved | rejected")
      .option("--json", "Print JSON", false),
  ).action(async (options: GatewayOptions & { status?: string }) => {
    const result = await callJarvisPolicyGateway("jarvis-policy.agent-proposals.list", options, {
      status: options.status,
    });
    if (options.json) {
      writeJson(result);
      return;
    }
    const proposals = isRecord(result) && Array.isArray(result.proposals) ? result.proposals : [];
    if (proposals.length === 0) {
      writeLine("no agent proposals" + (options.status ? ` with status "${options.status}"` : ""));
      return;
    }
    for (const p of proposals) {
      if (!isRecord(p)) {
        continue;
      }
      writeLine(`#${p.id}  ${String(p.status).padEnd(8)}  ${p.name}  - ${p.purpose}`);
      writeLine(`      tools: ${(p.allowedTools as string[] | undefined)?.join(", ") ?? "(none)"}`);
    }
  });

  addGatewayClientOptions(
    agentProposals
      .command("show")
      .argument("<id>", "Proposal id")
      .option("--json", "Print JSON", false),
  ).action(async (id: string, options: GatewayOptions) => {
    const result = await callJarvisPolicyGateway("jarvis-policy.agent-proposals.get", options, {
      id: Number(id),
    });
    writeJson(result);
  });

  addGatewayClientOptions(
    agentProposals
      .command("reject")
      .argument("<id>", "Proposal id")
      .option("--json", "Print JSON", false),
  ).action(async (id: string, options: GatewayOptions) => {
    const result = await callJarvisPolicyGateway("jarvis-policy.agent-proposals.decide", options, {
      id: Number(id),
      status: "rejected",
    });
    if (options.json) {
      writeJson(result);
      return;
    }
    writeLine(`Proposal #${id} rejected. Nothing was created.`);
  });

  addGatewayClientOptions(
    agentProposals
      .command("approve")
      .argument("<id>", "Proposal id")
      .option("--json", "Print JSON", false)
      .option(
        "--live",
        "Skip staging: let the new agent's message sends go through for real immediately",
        false,
      ),
  ).action(async (id: string, options: GatewayOptions & { live?: boolean }) => {
    const got = await callJarvisPolicyGateway("jarvis-policy.agent-proposals.get", options, {
      id: Number(id),
    });
    if (!isRecord(got) || !isRecord(got.proposal)) {
      throw new Error(`proposal #${id} not found`);
    }
    const proposal = got.proposal as {
      id: number;
      name: string;
      systemPrompt: string;
      allowedTools: string[];
      model?: string;
      maxActionsPerHour?: number;
      maxDiskMb?: number;
      status: string;
    };
    if (proposal.status !== "pending") {
      throw new Error(`proposal #${id} is already "${proposal.status}", not pending`);
    }

    // 1) Create the base agent entry (name/workspace/model). agents.create does not accept
    // tools/sandbox fields, so those are added in the next step. Tolerate "already exists" so
    // retrying after a failed step 2 (e.g. a stale baseHash) doesn't abort before reaching it -
    // the agent would otherwise sit with no sandbox/tool restriction indefinitely.
    let agentId = proposal.name;
    try {
      const createResult = await callAdminGateway("agents.create", options, {
        name: proposal.name,
        workspace: `~/.sakha/workspace-${proposal.name}`,
        model: proposal.model,
      });
      if (isRecord(createResult) && typeof createResult.agentId === "string") {
        agentId = createResult.agentId;
      }
    } catch (err) {
      if (!formatErrorMessage(err).includes("already exists")) {
        throw err;
      }
    }

    // 2) Add tools + sandbox config for the new entry only. config.patch merges arrays by
    // "id" (mergeObjectArraysById), so this cannot touch any other agent or any secret.
    // config.patch requires the current config's hash to guard against concurrent writes.
    const currentConfig = await callAdminGateway("config.get", options);
    const baseHash =
      isRecord(currentConfig) && typeof currentConfig.hash === "string"
        ? currentConfig.hash
        : undefined;
    const allowedTools = proposal.allowedTools;
    const patch = {
      agents: {
        list: [
          {
            id: agentId,
            tools: {
              allow: allowedTools,
              sandbox: { tools: { allow: allowedTools } },
            },
            sandbox: {
              mode: "all",
              scope: "agent",
              workspaceAccess: "none",
              docker: { network: "none" },
            },
          },
        ],
      },
    };
    await callAdminGateway("config.patch", options, {
      raw: JSON.stringify(patch),
      baseHash,
      note: `jarvis-policy agent-proposals approve ${id}: sandbox + tool allowlist for self-built agent "${agentId}"`,
    });

    // 3) Write the jarvis-policy manifest so Phase 2 enforcement covers this agent exactly
    // like every other one - same tool allowlist, no pre-approved spawn targets, resource caps.
    // Defaults to staging (Phase 8): a freshly self-built agent gets its message sends forced
    // to dry-run until the owner explicitly promotes it with `--live` or `staging set ... off`.
    writeManifest({
      id: agentId,
      name: proposal.name,
      systemPrompt: proposal.systemPrompt,
      model: proposal.model,
      allowedTools,
      allowedSpawnTargets: [],
      networkScope: ["localhost"],
      resourceLimits: {
        maxActionsPerHour: proposal.maxActionsPerHour ?? 100,
        maxDiskMb: proposal.maxDiskMb ?? 500,
      },
      staging: !options.live,
    });

    const decided = await callJarvisPolicyGateway("jarvis-policy.agent-proposals.decide", options, {
      id: proposal.id,
      status: "approved",
    });

    if (options.json) {
      writeJson({ agentId, decided });
      return;
    }
    writeLine(
      `Proposal #${id} approved. Agent "${agentId}" created, sandboxed, and manifest written.`,
    );
    writeLine(
      options.live
        ? "Approved live - message tool sends will go through normally."
        : `Approved in staging - message tool sends are forced to dry-run until you run: sakha jarvis-policy staging set ${agentId} off`,
    );
    writeLine("Restart the gateway for the new agent to become active.");
  });
}
