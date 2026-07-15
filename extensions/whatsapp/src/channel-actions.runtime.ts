// Whatsapp plugin module implements channel actions behavior.
import { createActionGate } from "sakha/plugin-sdk/channel-actions";
import type { ChannelMessageActionName } from "sakha/plugin-sdk/channel-contract";
import type { SakhaConfig } from "sakha/plugin-sdk/config-contracts";

export { listWhatsAppAccountIds, resolveWhatsAppAccount } from "./accounts.js";
export { resolveWhatsAppReactionLevel } from "./reaction-level.js";
export { createActionGate, type ChannelMessageActionName, type SakhaConfig };
