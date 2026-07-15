// Telegram plugin module implements bot message dispatch behavior.
export {
  getSessionEntry,
  resolveStorePath,
  type SessionEntry,
} from "sakha/plugin-sdk/session-store-runtime";
export { resolveMarkdownTableMode } from "sakha/plugin-sdk/markdown-table-runtime";
export { getAgentScopedMediaLocalRoots } from "sakha/plugin-sdk/media-runtime";
export { resolveChunkMode } from "sakha/plugin-sdk/reply-dispatch-runtime";
export {
  generateTelegramTopicLabel as generateTopicLabel,
  resolveAutoTopicLabelConfig,
} from "./auto-topic-label.js";
