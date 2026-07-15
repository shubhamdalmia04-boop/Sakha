// Diagnostics Prometheus API module exposes the plugin public contract.
export type {
  DiagnosticEventMetadata,
  DiagnosticEventPayload,
} from "sakha/plugin-sdk/diagnostic-runtime";
export { isInternalDiagnosticEventMetadata } from "sakha/plugin-sdk/diagnostic-runtime";
export {
  emptyPluginConfigSchema,
  type SakhaPluginApi,
  type SakhaPluginHttpRouteHandler,
  type SakhaPluginService,
  type SakhaPluginServiceContext,
} from "sakha/plugin-sdk/plugin-entry";
export { redactSensitiveText } from "sakha/plugin-sdk/security-runtime";
