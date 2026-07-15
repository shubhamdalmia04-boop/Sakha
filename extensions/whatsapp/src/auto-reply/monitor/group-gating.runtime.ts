// Whatsapp plugin module implements group gating behavior.
export {
  implicitMentionKindWhen,
  resolveInboundMentionDecision,
} from "sakha/plugin-sdk/channel-mention-gating";
export { hasControlCommand } from "sakha/plugin-sdk/command-detection";
export { createChannelHistoryWindow } from "sakha/plugin-sdk/reply-history";
export { parseActivationCommand } from "sakha/plugin-sdk/group-activation";
export { normalizeE164 } from "../../text-runtime.js";
