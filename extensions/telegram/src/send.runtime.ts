// Telegram plugin module implements send behavior.
export { requireRuntimeConfig } from "sakha/plugin-sdk/plugin-config-runtime";
export { resolveMarkdownTableMode } from "sakha/plugin-sdk/markdown-table-runtime";
export type { SakhaConfig } from "sakha/plugin-sdk/config-contracts";
export type { PollInput, MediaKind } from "sakha/plugin-sdk/media-runtime";
export {
  buildOutboundMediaLoadOptions,
  getImageMetadata,
  isGifMedia,
  kindFromMime,
  normalizePollInput,
  probeVideoDimensions,
} from "sakha/plugin-sdk/media-runtime";
export { loadWebMedia } from "sakha/plugin-sdk/web-media";
