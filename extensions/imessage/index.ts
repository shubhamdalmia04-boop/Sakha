// Imessage plugin entrypoint registers its Sakha integration.
import { defineBundledChannelEntry } from "sakha/plugin-sdk/channel-entry-contract";

export default defineBundledChannelEntry({
  id: "imessage",
  name: "iMessage",
  description: "iMessage channel plugin",
  importMetaUrl: import.meta.url,
  plugin: {
    specifier: "./channel-plugin-api.js",
    exportName: "imessagePlugin",
  },
  runtime: {
    specifier: "./runtime-api.js",
    exportName: "setIMessageRuntime",
  },
});
