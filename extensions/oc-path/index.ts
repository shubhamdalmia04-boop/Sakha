// OC Path plugin entrypoint registers its Sakha integration.
import { definePluginEntry } from "sakha/plugin-sdk/plugin-entry";
import { registerOcPathCli } from "./cli-registration.js";

export default definePluginEntry({
  id: "oc-path",
  name: "OC Path",
  description: "Adds the sakha path CLI for oc:// workspace file addressing.",
  register(api) {
    registerOcPathCli(api);
  },
});
