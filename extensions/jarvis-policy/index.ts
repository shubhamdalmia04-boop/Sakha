import type { GatewayRequestHandlerOptions } from "sakha/plugin-sdk/gateway-runtime";
// Jarvis policy engine plugin entrypoint. Sits between the brain/Paperclip and the body/tools
// (jarvis-spec.md Phase 2): intercepts every tool call and subagent-spawn request, checks it
// against the calling agent's Agent Spec manifest, and appends the decision to an audit log.
//
// Subagent spawning is a regular tool call (`sessions_spawn`, params.agentId = target agent),
// not a separately-blockable hook: the public `subagent_spawning`/`subagent_spawned` hooks are
// observation/compat-only (their result types have no `block` field). So spawn approval is
// enforced here, inline, as a target-aware check on the `sessions_spawn` tool call itself.
import { definePluginEntry } from "sakha/plugin-sdk/plugin-entry";
import {
  decideAgentProposal,
  getAgentProposal,
  listAgentProposals,
  type AgentProposalStatus,
} from "./src/agent-proposal-db.js";
import { countActionsSince, listRecentDecisions, recordDecision } from "./src/audit-db.js";
import { CALL_DISCLOSURE_LINE, messageStartsWithDisclosure } from "./src/call-disclosure.js";
import { isChannelTrusted, listChannelTrust, setChannelTrust } from "./src/channel-trust-db.js";
import { registerJarvisPolicyCli } from "./src/cli.js";
import {
  MAX_CONSECUTIVE_DENIALS,
  recordDenialAndCheckEscalation,
  resetDenialStreak,
} from "./src/consecutive-denial-guard.js";
import {
  listQuarantinedFiles,
  scanAndRouteContent,
  writePendingContentFile,
} from "./src/content-scan.js";
import { createDailyDigestTool } from "./src/daily-digest-tool.js";
import { agentDiskUsageMb } from "./src/disk-usage.js";
import { clearIngestionHalt, getIngestionHaltState } from "./src/ingestion-halt-db.js";
import { getLockdownState, isLockdownEngaged, setLockdown } from "./src/lockdown-db.js";
import { listManifestAgentIds, loadManifest, writeManifest } from "./src/manifest.js";
import { isThirdPartyOutboundSend } from "./src/outbound-third-party.js";
import { createProposeAgentTool } from "./src/propose-agent-tool.js";
import { findProtectedPathMatch } from "./src/protected-paths.js";
import { isRepeatedToolCallLoop } from "./src/tool-loop-guard.js";
import { isVisionCloudEnabled, setVisionCloudEnabled } from "./src/vision-consent-db.js";

const ONE_HOUR_MS = 60 * 60 * 1000;
const SPAWN_TOOL_NAME = "sessions_spawn";
const VOICE_CALL_TOOL_NAME = "voice_call";
const MESSAGE_TOOL_NAME = "message";
// mail_send (extensions/windows-ingest) is a second proactive-send surface beyond the
// generic `message` tool - same draft-only-until-trusted contract (jarvis-spec.md Phase 7,
// principle #12), just a channel with no pairing-approval flow of its own. Its tool schema
// deliberately has no "channel" param (the model shouldn't need to know/set that internally -
// there's exactly one channel this tool could ever send through), so unlike MESSAGE_TOOL_NAME
// the channel name for its trust check is fixed here rather than read from params.
const MAIL_SEND_TOOL_NAME = "mail_send";
const FIXED_OUTBOUND_TOOL_CHANNELS: Record<string, string> = { [MAIL_SEND_TOOL_NAME]: "mail" };

// Curated tool catalog for the self-service Control UI toggle (jarvis-spec.md Phase 9).
// Deliberately scoped to tools that are either app-level (calendar/messaging/web), scoped/
// read-only/policy-inheriting Sakha core tools (sessions_*, goals, tts), or device/system-
// control tools the owner has explicitly opted into (gateway, nodes, cron, whatsapp_login) -
// not the full ~49-tool Sakha catalog. Raw exec/filesystem tools (read, write, edit,
// apply_patch, exec, process) stay out of this catalog entirely: they allow arbitrary code
// execution and file writes on the host, a different risk tier from everything else here.
const TOOL_CATALOG = [
  { name: "calendar_events", label: "List Calendar Events" },
  { name: "calendar_add_event", label: "Add Calendar Event" },
  { name: "message", label: "Send Message" },
  { name: "daily_digest", label: "Daily Digest" },
  { name: "web_fetch", label: "Web Fetch" },
  { name: "web_search", label: "Web Search" },
  { name: "propose_agent", label: "Propose New Agent" },
  { name: "sessions_list", label: "List Sessions" },
  { name: "sessions_history", label: "Read Session History" },
  { name: "sessions_send", label: "Send To Session" },
  { name: "session_status", label: "Session Status" },
  { name: "agents_list", label: "List Agents" },
  { name: "get_goal", label: "Get Thread Goal" },
  { name: "create_goal", label: "Create Thread Goal" },
  { name: "update_goal", label: "Update Thread Goal" },
  { name: "tts", label: "Text To Speech" },
  { name: "gateway", label: "Gateway Control" },
  { name: "nodes", label: "Nodes & Devices" },
  { name: "cron", label: "Scheduled Jobs" },
  { name: "whatsapp_login", label: "WhatsApp Re-Pair" },
  { name: "subagents", label: "List Subagents" },
  { name: "sessions_yield", label: "Yield For Subagent" },
  { name: "sessions_spawn", label: "Spawn Subagent" },
  { name: "memory_search", label: "Search Memory" },
  { name: "memory_get", label: "Read Memory File" },
  { name: "remember_discussion", label: "Remember Discussion" },
  { name: "query_discussions", label: "Query Discussions" },
  { name: "schedule_meeting_recap", label: "Schedule Meeting Recap" },
  { name: "image", label: "Describe Image" },
  { name: "ingest_photos", label: "Ingest Recent Photos" },
  // skill_workshop deliberately excluded: its host-side construction is gated on
  // `sandboxed === false` (src/agents/sakha-tools.ts), unconditionally on whether the
  // agent runs sandboxed at all - not on workspaceAccess. main always runs sandbox.mode: "all"
  // (Phase 3), so the tool can never actually construct here; keeping it in the catalog would
  // just be a permanent no-op with a startup warning.
] as const;

function sendError(respond: GatewayRequestHandlerOptions["respond"], err: unknown): void {
  respond(false, undefined, {
    code: "INTERNAL",
    message: err instanceof Error ? err.message : String(err),
  });
}

export default definePluginEntry({
  id: "jarvis-policy",
  name: "Jarvis Policy Engine",
  description:
    "Per-agent tool-call and subagent-spawn policy enforcement, an append-only audit log, and master lockdown control.",
  register(api) {
    api.on(
      "before_tool_call",
      (event, ctx) => {
        const agentId = ctx.agentId ?? "unknown";

        // Shared deny helper (consecutive-denial-guard.ts): every deny path below records the
        // decision as before, but also escalates to a stronger, more directive blockReason once
        // this turn has been denied MAX_CONSECUTIVE_DENIALS times in a row - the concrete fix for
        // a real incident where a bare "hey" triggered 11+ hallucinated, non-identical
        // sessions_spawn attempts over ~10 minutes with no reply ever sent, evading the
        // exact-match tool-loop-guard the whole time.
        const denyToolCall = (params: { reason: string; blockReason: string }) => {
          recordDecision({
            agentId,
            sessionKey: ctx.sessionKey,
            eventType: "tool_call",
            toolName: event.toolName,
            decision: "deny",
            reason: params.reason,
          });
          const escalate = recordDenialAndCheckEscalation(event.runId);
          return {
            block: true,
            blockReason: escalate
              ? `You've had ${MAX_CONSECUTIVE_DENIALS} tool calls denied in a row this turn and are not making progress. Stop trying different tool calls. Reply to the user directly right now: explain in plain language what you were trying to do and what's blocking you, or just answer their actual message if the tool call wasn't necessary. Do not attempt another tool call this turn.`
              : params.blockReason,
          };
        };

        // Master lockdown (jarvis-spec.md Phase 5) always wins: block every tool call the
        // instant it is engaged, regardless of manifest, before any other check runs.
        if (isLockdownEngaged()) {
          recordDecision({
            agentId,
            sessionKey: ctx.sessionKey,
            eventType: "tool_call",
            toolName: event.toolName,
            decision: "deny",
            reason: "master-lockdown-engaged",
          });
          return {
            block: true,
            blockReason: "Master lockdown is engaged. All tool calls are blocked.",
          };
        }

        // Repeated-tool-call loop guard (jarvis-spec.md Phase 9 incident): a small local model
        // called web_search 30+ times with the identical query in one turn, alone overflowing the
        // context window. Applies to every agent regardless of manifest state, same reasoning as
        // lockdown above - this is a hardware/model-safety floor, not a per-agent policy choice.
        if (
          isRepeatedToolCallLoop({
            runId: event.runId,
            toolName: event.toolName,
            toolParams: event.params,
          })
        ) {
          return denyToolCall({
            reason: "repeated-identical-tool-call-loop",
            blockReason: `You've already called "${event.toolName}" with these exact same parameters multiple times in this turn. Stop repeating it - use the result you already have, or answer/ask the user directly instead of calling it again.`,
          });
        }

        // Protected-path guard (tool-builder capability): no agent, regardless of its own
        // manifest's allowedTools, may write/edit a file or exec a command referencing
        // jarvis-policy's own source, manifests, state, or the root config. This is the
        // concrete mechanism that keeps a self-built or self-modifying agent (e.g. the
        // sandboxed tool-builder agent) from ever being able to weaken its own guardrails -
        // checked unconditionally, before the manifest lookup, same tier as lockdown/loop guard.
        const protectedMatch = findProtectedPathMatch(event.toolName, event.params);
        if (protectedMatch) {
          return denyToolCall({
            reason: `protected-path-blocked:${protectedMatch}`,
            blockReason: `This tool call references a protected jarvis-policy path ("${protectedMatch}"). Modifying jarvis-policy's own code, manifests, state, or the root config is never permitted, regardless of allowedTools.`,
          });
        }

        // Outbound AI-disclosure line (jarvis-spec.md Phase 6, principle #9: "no silent
        // impersonation"). This is non-negotiable and applies to every agent regardless of
        // manifest state - it is checked here, before the manifest lookup, so it can never
        // be bypassed by an agent that hasn't opted into Phase 2 enforcement yet.
        if (
          event.toolName === VOICE_CALL_TOOL_NAME &&
          event.params?.action === "initiate_call" &&
          !messageStartsWithDisclosure(String(event.params?.message ?? ""))
        ) {
          return denyToolCall({
            reason: "outbound-call-missing-ai-disclosure",
            blockReason: `Every outbound call must open with the fixed AI-disclosure line. Prepend this exact text to "message": "${CALL_DISCLOSURE_LINE}"`,
          });
        }

        // Draft-only outbound integrations (jarvis-spec.md Phase 7, principle #12): a proactive
        // send to anyone other than a known owner is blocked until the owner has explicitly
        // marked that channel trusted. Replies to whoever is already talking to the agent are
        // never affected (see isThirdPartyOutboundSend). The message tool's own "channel" field
        // is optional and can be omitted even for a real send (confirmed live), so a missing
        // channel name is treated as untrusted-by-default rather than skipped - fail closed.
        // mail_send has a fixed channel (see FIXED_OUTBOUND_TOOL_CHANNELS) rather than reading
        // one from params, since its schema never exposes a "channel" field for the model to set.
        const fixedOutboundChannel = FIXED_OUTBOUND_TOOL_CHANNELS[event.toolName];
        if (
          (event.toolName === MESSAGE_TOOL_NAME || fixedOutboundChannel) &&
          isThirdPartyOutboundSend(
            fixedOutboundChannel
              ? { ...event.params, channel: fixedOutboundChannel }
              : event.params,
          )
        ) {
          const channelName =
            fixedOutboundChannel ??
            (typeof event.params.channel === "string" ? event.params.channel : "(unspecified)");
          if (!isChannelTrusted(channelName)) {
            return denyToolCall({
              reason: `third-party-send-untrusted-channel:${channelName}`,
              blockReason: `Sending to a third party on "${channelName}" requires the owner to mark that channel trusted first (draft-only until then). Tell the owner what you wanted to send instead of sending it.`,
            });
          }
        }

        const manifest = loadManifest(agentId);

        // No manifest on file: this agent hasn't opted into Phase 2 enforcement yet.
        // Allow but log loudly so an ungoverned agent is always visible in the audit trail.
        if (!manifest) {
          recordDecision({
            agentId,
            sessionKey: ctx.sessionKey,
            eventType: "tool_call",
            toolName: event.toolName,
            decision: "allow",
            reason: "no-manifest-fail-open",
          });
          resetDenialStreak(event.runId);
          return;
        }

        if (!manifest.allowedTools.includes(event.toolName)) {
          return denyToolCall({
            reason: "tool-not-in-manifest-allowlist",
            blockReason: `Tool "${event.toolName}" is not in the allowed-tools list for agent "${agentId}".`,
          });
        }

        if (event.toolName === SPAWN_TOOL_NAME) {
          const targetAgentId = String(event.params?.agentId ?? "");
          const allowed = manifest.allowedSpawnTargets?.includes(targetAgentId) ?? false;
          if (!allowed) {
            recordDecision({
              agentId,
              sessionKey: ctx.sessionKey,
              eventType: "subagent_spawn",
              targetAgentId,
              decision: "deny",
              reason: "target-not-in-manifest-spawn-allowlist",
            });
            const escalate = recordDenialAndCheckEscalation(event.runId);
            return {
              block: true,
              blockReason: escalate
                ? `You've had ${MAX_CONSECUTIVE_DENIALS} tool calls denied in a row this turn and are not making progress. Stop trying different tool calls. Reply to the user directly right now: explain in plain language what you were trying to do and what's blocking you, or just answer their actual message if the tool call wasn't necessary. Do not attempt another tool call this turn.`
                : `Agent "${agentId}" is not pre-approved to spawn "${targetAgentId}".`,
            };
          }
          recordDecision({
            agentId,
            sessionKey: ctx.sessionKey,
            eventType: "subagent_spawn",
            targetAgentId,
            decision: "allow",
            reason: "ok",
          });
        }

        const maxPerHour = manifest.resourceLimits?.maxActionsPerHour;
        if (maxPerHour !== undefined) {
          const sinceIso = new Date(Date.now() - ONE_HOUR_MS).toISOString();
          const count = countActionsSince(agentId, sinceIso);
          if (count >= maxPerHour) {
            return denyToolCall({
              reason: `rate-limit-exceeded (${count}/${maxPerHour} per hour)`,
              blockReason: `Agent "${agentId}" exceeded its rate limit of ${maxPerHour} actions/hour.`,
            });
          }
        }

        const maxDiskMb = manifest.resourceLimits?.maxDiskMb;
        if (maxDiskMb !== undefined) {
          const usedMb = agentDiskUsageMb(agentId);
          if (usedMb > maxDiskMb) {
            return denyToolCall({
              reason: `disk-cap-exceeded (${usedMb.toFixed(1)}MB/${maxDiskMb}MB)`,
              blockReason: `Agent "${agentId}" exceeded its disk cap of ${maxDiskMb}MB.`,
            });
          }
        }

        // Staging mode (jarvis-spec.md Phase 8): a newly built agent can be exercised for real
        // without ever reaching a channel. Forced after every other gate above has already
        // passed, so staging never loosens anything - it only adds a dry-run floor on top.
        // "poll" is read-only (no outside side effect), so it is left alone.
        if (
          event.toolName === MESSAGE_TOOL_NAME &&
          manifest.staging === true &&
          event.params?.action !== "poll" &&
          event.params?.dryRun !== true
        ) {
          recordDecision({
            agentId,
            sessionKey: ctx.sessionKey,
            eventType: "tool_call",
            toolName: event.toolName,
            decision: "allow",
            reason: "staging-mode-forced-dry-run",
          });
          resetDenialStreak(event.runId);
          return { params: { ...event.params, dryRun: true } };
        }

        recordDecision({
          agentId,
          sessionKey: ctx.sessionKey,
          eventType: "tool_call",
          toolName: event.toolName,
          decision: "allow",
          reason: "ok",
        });
        resetDenialStreak(event.runId);
        return;
      },
      { priority: 1000 },
    );

    api.registerGatewayMethod(
      "jarvis-policy.lockdown.get",
      ({ respond }: GatewayRequestHandlerOptions) => {
        respond(true, getLockdownState());
      },
      { scope: "operator.read" },
    );

    api.registerGatewayMethod(
      "jarvis-policy.lockdown.set",
      ({ params, respond }: GatewayRequestHandlerOptions) => {
        try {
          const enabled = params.enabled === true;
          const state = setLockdown({
            enabled,
            reason: typeof params.reason === "string" ? params.reason : undefined,
          });
          recordDecision({
            agentId: "master-lockdown",
            eventType: "lockdown",
            decision: enabled ? "deny" : "allow",
            reason: enabled
              ? `lockdown-engaged: ${state.reason ?? "no reason given"}`
              : "lockdown-released",
          });
          respond(true, state);
        } catch (err) {
          sendError(respond, err);
        }
      },
      { scope: "operator.write" },
    );

    // Ingestion-halt: a separate, narrower state from master lockdown above - only gates the
    // content-scan pipeline (checked inside scanAndRouteContent), never before_tool_call. No
    // ".set" method: engagement only ever happens internally from a malicious-content verdict,
    // never from the UI/CLI - only "get" (poll) and "clear" (owner action after manual review).
    api.registerGatewayMethod(
      "jarvis-policy.ingestion-halt.get",
      ({ respond }: GatewayRequestHandlerOptions) => {
        respond(true, getIngestionHaltState());
      },
      { scope: "operator.read" },
    );

    api.registerGatewayMethod(
      "jarvis-policy.ingestion-halt.clear",
      ({ respond }: GatewayRequestHandlerOptions) => {
        try {
          const state = clearIngestionHalt();
          recordDecision({
            agentId: "ingestion-halt",
            eventType: "content_scan",
            decision: "allow",
            reason: "ingestion-halt-cleared-by-owner",
          });
          respond(true, state);
        } catch (err) {
          sendError(respond, err);
        }
      },
      { scope: "operator.write" },
    );

    // Vision cloud consent: whether agents.defaults.imageModel points at OpenAI (fast, accurate)
    // or stays local Ollama (default, off). This only records the flag - the caller (CLI or UI)
    // is responsible for the config.patch on agents.defaults.imageModel itself, same
    // plugin-boundary split used by agent-proposals/tools-control.
    api.registerGatewayMethod(
      "jarvis-policy.vision-consent.get",
      ({ respond }: GatewayRequestHandlerOptions) => {
        respond(true, { enabled: isVisionCloudEnabled() });
      },
      { scope: "operator.read" },
    );

    api.registerGatewayMethod(
      "jarvis-policy.vision-consent.set",
      ({ params, respond }: GatewayRequestHandlerOptions) => {
        respond(true, setVisionCloudEnabled(params.enabled === true));
      },
      { scope: "operator.write" },
    );

    api.registerGatewayMethod(
      "jarvis-policy.quarantine.list",
      async ({ respond }: GatewayRequestHandlerOptions) => {
        try {
          respond(true, { files: await listQuarantinedFiles() });
        } catch (err) {
          sendError(respond, err);
        }
      },
      { scope: "operator.read" },
    );

    // Direct test entrypoint for the content-scan pipeline - lets the CLI (and this session's
    // verification pass) exercise writePendingContentFile + scanAndRouteContent without needing a
    // real content-source plugin (e.g. email) to exist yet.
    api.registerGatewayMethod(
      "jarvis-policy.content-scan.test",
      async ({ params, respond }: GatewayRequestHandlerOptions) => {
        try {
          const source = typeof params.source === "string" ? params.source : "";
          const content = typeof params.content === "string" ? params.content : "";
          if (!source || !content) {
            respond(false, undefined, {
              code: "INVALID_REQUEST",
              message: "source and content required",
            });
            return;
          }
          const itemId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
          const pendingPath = await writePendingContentFile({ source, itemId, content });
          const result = await scanAndRouteContent({ api, source, pendingPath, itemId });
          respond(true, { itemId, result });
        } catch (err) {
          sendError(respond, err);
        }
      },
      { scope: "operator.write" },
    );

    api.registerGatewayMethod(
      "jarvis-policy.audit.list",
      ({ params, respond }: GatewayRequestHandlerOptions) => {
        try {
          const agentId = typeof params.agentId === "string" ? params.agentId : undefined;
          const limit = typeof params.limit === "number" ? params.limit : undefined;
          respond(true, { decisions: listRecentDecisions({ agentId, limit }) });
        } catch (err) {
          sendError(respond, err);
        }
      },
      { scope: "operator.read" },
    );

    api.registerGatewayMethod(
      "jarvis-policy.channel-trust.list",
      ({ respond }: GatewayRequestHandlerOptions) => {
        respond(true, { channels: listChannelTrust() });
      },
      { scope: "operator.read" },
    );

    api.registerGatewayMethod(
      "jarvis-policy.channel-trust.set",
      ({ params, respond }: GatewayRequestHandlerOptions) => {
        try {
          const channel = typeof params.channel === "string" ? params.channel : "";
          if (!channel) {
            respond(false, undefined, { code: "INVALID_REQUEST", message: "channel required" });
            return;
          }
          const trusted = params.trusted === true;
          const state = setChannelTrust(channel, trusted);
          recordDecision({
            agentId: "channel-trust",
            eventType: "channel_trust",
            decision: trusted ? "allow" : "deny",
            reason: trusted
              ? `channel-trusted-for-third-party-sends:${channel}`
              : `channel-reset-to-draft-only:${channel}`,
          });
          respond(true, state);
        } catch (err) {
          sendError(respond, err);
        }
      },
      { scope: "operator.write" },
    );

    api.registerGatewayMethod(
      "jarvis-policy.staging.list",
      ({ respond }: GatewayRequestHandlerOptions) => {
        const agents = listManifestAgentIds().map((agentId) => ({
          agentId,
          staging: loadManifest(agentId)?.staging === true,
        }));
        respond(true, { agents });
      },
      { scope: "operator.read" },
    );

    api.registerGatewayMethod(
      "jarvis-policy.staging.set",
      ({ params, respond }: GatewayRequestHandlerOptions) => {
        try {
          const targetAgentId = typeof params.agentId === "string" ? params.agentId : "";
          if (!targetAgentId) {
            respond(false, undefined, { code: "INVALID_REQUEST", message: "agentId required" });
            return;
          }
          const manifest = loadManifest(targetAgentId);
          if (!manifest) {
            respond(false, undefined, {
              code: "NOT_FOUND",
              message: `no manifest on file for agent "${targetAgentId}"`,
            });
            return;
          }
          const staging = params.staging === true;
          writeManifest({ ...manifest, staging });
          recordDecision({
            agentId: targetAgentId,
            eventType: "agent_proposal",
            decision: "allow",
            reason: staging
              ? `staging-enabled:${targetAgentId}`
              : `staging-disabled-promoted-to-live:${targetAgentId}`,
          });
          respond(true, { agentId: targetAgentId, staging });
        } catch (err) {
          sendError(respond, err);
        }
      },
      { scope: "operator.write" },
    );

    api.registerGatewayMethod(
      "jarvis-policy.tools.list",
      ({ params, respond }: GatewayRequestHandlerOptions) => {
        const targetAgentId = typeof params.agentId === "string" ? params.agentId : "main";
        const manifest = loadManifest(targetAgentId);
        const allowed = new Set(manifest?.allowedTools ?? []);
        const tools = TOOL_CATALOG.map((entry) => ({
          ...entry,
          enabled: allowed.has(entry.name),
        }));
        respond(true, { agentId: targetAgentId, tools });
      },
      { scope: "operator.read" },
    );

    // Only syncs jarvis-policy's own manifest (this plugin's concern). The caller is
    // responsible for also patching `agents.list[].tools.allow`/`sandbox.tools.allow` via the
    // core `config.patch` gateway method, the same public RPC the CLI's agent-proposals approve
    // flow already uses - jarvis-policy has no blessed seam to call that internally itself
    // (plugin boundary: no core src/** imports), so the two writes are orchestrated by the
    // caller (Control UI or CLI) rather than brokered through one plugin RPC.
    api.registerGatewayMethod(
      "jarvis-policy.tools.set",
      ({ params, respond }: GatewayRequestHandlerOptions) => {
        try {
          const targetAgentId = typeof params.agentId === "string" ? params.agentId : "";
          const tool = typeof params.tool === "string" ? params.tool : "";
          if (!targetAgentId || !tool) {
            respond(false, undefined, {
              code: "INVALID_REQUEST",
              message: "agentId and tool required",
            });
            return;
          }
          const manifest = loadManifest(targetAgentId);
          if (!manifest) {
            respond(false, undefined, {
              code: "NOT_FOUND",
              message: `no manifest on file for agent "${targetAgentId}"`,
            });
            return;
          }
          const enabled = params.enabled === true;
          const current = new Set(manifest.allowedTools);
          if (enabled) {
            current.add(tool);
          } else {
            current.delete(tool);
          }
          const allowedTools = TOOL_CATALOG.map((entry) => entry.name).filter((name) =>
            current.has(name),
          );
          writeManifest({ ...manifest, allowedTools });
          recordDecision({
            agentId: targetAgentId,
            eventType: "tool_call",
            toolName: tool,
            decision: enabled ? "allow" : "deny",
            reason: enabled ? `owner-enabled-tool:${tool}` : `owner-disabled-tool:${tool}`,
          });
          respond(true, { agentId: targetAgentId, allowedTools });
        } catch (err) {
          sendError(respond, err);
        }
      },
      { scope: "operator.write" },
    );

    api.registerGatewayMethod(
      "jarvis-policy.agent-proposals.list",
      ({ params, respond }: GatewayRequestHandlerOptions) => {
        const status =
          typeof params.status === "string" ? (params.status as AgentProposalStatus) : undefined;
        respond(true, { proposals: listAgentProposals(status) });
      },
      { scope: "operator.read" },
    );

    api.registerGatewayMethod(
      "jarvis-policy.agent-proposals.get",
      ({ params, respond }: GatewayRequestHandlerOptions) => {
        const id = typeof params.id === "number" ? params.id : Number(params.id);
        const proposal = getAgentProposal(id);
        if (!proposal) {
          respond(false, undefined, { code: "NOT_FOUND", message: `proposal #${id} not found` });
          return;
        }
        respond(true, { proposal });
      },
      { scope: "operator.read" },
    );

    api.registerGatewayMethod(
      "jarvis-policy.agent-proposals.decide",
      ({ params, respond }: GatewayRequestHandlerOptions) => {
        try {
          const id = typeof params.id === "number" ? params.id : Number(params.id);
          const status = params.status === "approved" ? "approved" : "rejected";
          const proposal = decideAgentProposal(id, status);
          if (!proposal) {
            respond(false, undefined, { code: "NOT_FOUND", message: `proposal #${id} not found` });
            return;
          }
          recordDecision({
            agentId: proposal.proposedBy,
            eventType: "agent_proposal",
            decision: status === "approved" ? "allow" : "deny",
            reason: `agent-proposal-${status}:${proposal.name} (#${id})`,
          });
          respond(true, { proposal });
        } catch (err) {
          sendError(respond, err);
        }
      },
      { scope: "operator.write" },
    );

    // Writes the Phase 2 manifest and flips the proposal to "approved" - the two jarvis-policy-
    // owned steps of the approve flow that a browser client cannot do itself (writeManifest needs
    // server-side file access). The caller (Control UI or CLI) is responsible for the two core-owned
    // steps first (agents.create, config.patch) - same plugin-boundary split used by the CLI's own
    // approve command (src/cli.ts) and by the Control UI's tools-control.ts toggle.
    api.registerGatewayMethod(
      "jarvis-policy.agent-proposals.finalize-approval",
      ({ params, respond }: GatewayRequestHandlerOptions) => {
        try {
          const id = typeof params.id === "number" ? params.id : Number(params.id);
          const agentId = typeof params.agentId === "string" ? params.agentId : "";
          const live = params.live === true;
          if (!agentId) {
            respond(false, undefined, { code: "INVALID_REQUEST", message: "agentId required" });
            return;
          }
          const proposal = getAgentProposal(id);
          if (!proposal) {
            respond(false, undefined, { code: "NOT_FOUND", message: `proposal #${id} not found` });
            return;
          }
          if (proposal.status !== "pending") {
            respond(false, undefined, {
              code: "INVALID_REQUEST",
              message: `proposal #${id} is already "${proposal.status}", not pending`,
            });
            return;
          }
          writeManifest({
            id: agentId,
            name: proposal.name,
            systemPrompt: proposal.systemPrompt,
            model: proposal.model,
            allowedTools: proposal.allowedTools,
            allowedSpawnTargets: [],
            networkScope: ["localhost"],
            resourceLimits: {
              maxActionsPerHour: proposal.maxActionsPerHour ?? 100,
              maxDiskMb: proposal.maxDiskMb ?? 500,
            },
            staging: !live,
          });
          const decided = decideAgentProposal(id, "approved");
          recordDecision({
            agentId: proposal.proposedBy,
            eventType: "agent_proposal",
            decision: "allow",
            reason: `agent-proposal-approved:${proposal.name} (#${id})`,
          });
          respond(true, { agentId, proposal: decided });
        } catch (err) {
          sendError(respond, err);
        }
      },
      { scope: "operator.write" },
    );

    api.registerTool(createProposeAgentTool());
    api.registerTool(createDailyDigestTool());

    api.registerCli(
      async ({ program }) => {
        registerJarvisPolicyCli({ program });
      },
      {
        commands: ["jarvis-policy"],
        descriptors: [
          {
            name: "jarvis-policy",
            description: "Master lockdown control and policy audit log",
            hasSubcommands: true,
          },
        ],
      },
    );
  },
});
