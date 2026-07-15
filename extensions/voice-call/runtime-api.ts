// Private runtime barrel for the bundled Voice Call extension.
// Keep this barrel thin and aligned with the local extension surface.

export { definePluginEntry } from "sakha/plugin-sdk/plugin-entry";
export type { SakhaPluginApi } from "sakha/plugin-sdk/plugin-entry";
export type { GatewayRequestHandlerOptions } from "sakha/plugin-sdk/gateway-runtime";
export {
  isRequestBodyLimitError,
  readRequestBodyWithLimit,
  requestBodyErrorToText,
} from "sakha/plugin-sdk/webhook-request-guards";
export { fetchWithSsrFGuard, isBlockedHostnameOrIp } from "sakha/plugin-sdk/ssrf-runtime";
export type { SessionEntry } from "sakha/plugin-sdk/session-store-runtime";
export {
  TtsAutoSchema,
  TtsConfigSchema,
  TtsModeSchema,
  TtsProviderSchema,
} from "sakha/plugin-sdk/tts-runtime";
export { sleep } from "sakha/plugin-sdk/runtime-env";
