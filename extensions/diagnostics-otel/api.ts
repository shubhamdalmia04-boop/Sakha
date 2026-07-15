// Diagnostics Otel API module exposes the plugin public contract.
export {
  createChildDiagnosticTraceContext,
  createDiagnosticTraceContext,
  emitDiagnosticEvent,
  formatDiagnosticTraceparent,
  isValidDiagnosticSpanId,
  isValidDiagnosticTraceFlags,
  isValidDiagnosticTraceId,
  onDiagnosticEvent,
  parseDiagnosticTraceparent,
  type DiagnosticEventMetadata,
  type DiagnosticEventPayload,
  type DiagnosticTraceContext,
} from "sakha/plugin-sdk/diagnostic-runtime";
export { emptyPluginConfigSchema, type SakhaPluginApi } from "sakha/plugin-sdk/plugin-entry";
export type { SakhaPluginService, SakhaPluginServiceContext } from "sakha/plugin-sdk/plugin-entry";
export { redactSensitiveText } from "sakha/plugin-sdk/security-runtime";
