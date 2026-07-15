// Open Prose plugin entrypoint registers its Sakha integration.
import { definePluginEntry, type SakhaPluginApi } from "./runtime-api.js";

export default definePluginEntry({
  id: "open-prose",
  name: "OpenProse",
  description: "Plugin-shipped prose skills bundle",
  register(_api: SakhaPluginApi) {
    // OpenProse is delivered via plugin-shipped skills.
  },
});
