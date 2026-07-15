// Detects whether an outbound `message` tool call targets a third party (jarvis-spec.md
// Phase 7, principle #12). Replies with no explicit target go back to whoever is already
// talking to the agent - always safe, never gated. An explicit target is a proactive send;
// if it doesn't match the channel's known owner identity, treat it as third-party and
// subject it to the channel-trust gate.
import { getRuntimeConfig } from "sakha/plugin-sdk/runtime-config-snapshot";

// Same field-name aliases the message tool itself resolves a target from
// (src/agents/tools/message-tool.ts ~line 210: ["target", "to", "channelId"]). Checking only
// "target"/"targets" let a model-chosen "to" field slip through the gate entirely.
const TARGET_FIELD_NAMES = ["target", "to", "channelId"] as const;

function normalizeTarget(value: string): string {
  return value.trim().toLowerCase();
}

function collectExplicitTargets(params: Record<string, unknown>): string[] {
  const targets: string[] = [];
  for (const key of TARGET_FIELD_NAMES) {
    const value = params[key];
    if (typeof value === "string" && value.trim()) {
      targets.push(value);
    }
  }
  if (Array.isArray(params.targets)) {
    for (const value of params.targets) {
      if (typeof value === "string" && value.trim()) {
        targets.push(value);
      }
    }
  }
  return targets;
}

/**
 * Known owner identities. `channels.<id>.allowFrom` is the configured static allowlist, but DM
 * pairing approvals do not get written there - they land in `commands.ownerAllowFrom` as
 * "<channel>:<id>" (set automatically on first pairing approval, see docs/cli/doctor.md). Both
 * sources are checked so this works whether the owner was configured up front or arrived via
 * pairing. When `channel` is omitted (the message tool call itself made "channel" optional and
 * resolves it separately at send time - confirmed live: a real call with no "channel" field
 * still dispatched over WhatsApp), every channel's owners are pooled: we cannot know in advance
 * which channel the omitted field will resolve to, and treating an unscoped send as safe by
 * default would defeat the whole guard.
 */
function ownerAllowlist(channel: string | undefined): string[] {
  const cfg = getRuntimeConfig() as {
    channels?: Record<string, { allowFrom?: string[] }>;
    commands?: { ownerAllowFrom?: string[] };
  };
  const owners: string[] = [];
  if (channel) {
    const allowFrom = cfg.channels?.[channel]?.allowFrom;
    if (Array.isArray(allowFrom)) {
      owners.push(...allowFrom);
    }
  } else {
    for (const entry of Object.values(cfg.channels ?? {})) {
      if (Array.isArray(entry.allowFrom)) {
        owners.push(...entry.allowFrom);
      }
    }
  }
  const ownerAllowFrom = cfg.commands?.ownerAllowFrom;
  if (Array.isArray(ownerAllowFrom)) {
    for (const entry of ownerAllowFrom) {
      if (typeof entry !== "string") {
        continue;
      }
      const separatorIndex = entry.indexOf(":");
      if (separatorIndex < 0) {
        continue;
      }
      const entryChannel = entry.slice(0, separatorIndex);
      if (!channel || entryChannel === channel) {
        owners.push(entry.slice(separatorIndex + 1));
      }
    }
  }
  return owners.map(normalizeTarget);
}

/** True if this `message` tool call is a proactive send to someone other than a known owner. */
export function isThirdPartyOutboundSend(params: Record<string, unknown>): boolean {
  const targets = collectExplicitTargets(params);
  if (targets.length === 0) {
    // No explicit target: replying to the current source conversation. Safe by definition.
    return false;
  }
  const channel = typeof params.channel === "string" ? params.channel : undefined;
  const owners = ownerAllowlist(channel);
  return targets.some((target) => !owners.includes(normalizeTarget(target)));
}
