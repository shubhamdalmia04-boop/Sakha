// Qa Matrix plugin entrypoint registers its Sakha integration.
import { definePluginEntry } from "sakha/plugin-sdk/plugin-entry";

export default definePluginEntry({
  id: "qa-matrix",
  name: "QA Matrix",
  description: "Matrix QA transport runner and substrate",
  register() {},
});
