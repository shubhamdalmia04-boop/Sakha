// Packed Plugin Sdk Type Smoke script supports Sakha repository automation.
type PublicPluginSdkModules = [
  typeof import("sakha/plugin-sdk"),
  typeof import("sakha/plugin-sdk/channel-entry-contract"),
  typeof import("sakha/plugin-sdk/config-contracts"),
  typeof import("sakha/plugin-sdk/provider-entry"),
  typeof import("sakha/plugin-sdk/runtime-env"),
];

const resolvedModules = null as unknown as PublicPluginSdkModules;

void resolvedModules;
