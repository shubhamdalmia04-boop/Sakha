// Imessage API module exposes the plugin public contract.
import { formatTrimmedAllowFromEntries } from "sakha/plugin-sdk/channel-config-helpers";
import { PAIRING_APPROVED_MESSAGE } from "sakha/plugin-sdk/channel-status";
import { DEFAULT_ACCOUNT_ID, getChatChannelMeta, type ChannelPlugin } from "sakha/plugin-sdk/core";
import { resolveChannelMediaMaxBytes } from "sakha/plugin-sdk/media-runtime";
import { collectStatusIssuesFromLastError } from "sakha/plugin-sdk/status-helpers";
import { normalizeIMessageMessagingTarget } from "./normalize.js";
export { chunkTextForOutbound } from "sakha/plugin-sdk/text-chunking";

export {
  collectStatusIssuesFromLastError,
  DEFAULT_ACCOUNT_ID,
  formatTrimmedAllowFromEntries,
  getChatChannelMeta,
  normalizeIMessageMessagingTarget,
  PAIRING_APPROVED_MESSAGE,
  resolveChannelMediaMaxBytes,
};

export type { ChannelPlugin };
