// Focused runtime contract for memory plugin config/state/helpers.

export type { AnyAgentTool } from "./host/sakha-runtime-agent.js";
export { resolveCronStyleNow } from "./host/sakha-runtime-agent.js";
export { DEFAULT_AGENT_COMPACTION_RESERVE_TOKENS_FLOOR } from "./host/sakha-runtime-agent.js";
export { resolveDefaultAgentId, resolveSessionAgentId } from "./host/sakha-runtime-agent.js";
export { resolveMemorySearchConfig } from "./host/sakha-runtime-agent.js";
export {
  asToolParamsRecord,
  jsonResult,
  readNumberParam,
  readStringParam,
} from "./host/sakha-runtime-agent.js";
export { SILENT_REPLY_TOKEN } from "./host/sakha-runtime-session.js";
export { parseNonNegativeByteSize } from "./host/sakha-runtime-config.js";
export {
  getRuntimeConfig,
  /** @deprecated Use getRuntimeConfig(), or pass the already loaded config through the call path. */
  loadConfig,
} from "./host/sakha-runtime-config.js";
export { resolveStateDir } from "./host/sakha-runtime-config.js";
export { resolveSessionTranscriptsDirForAgent } from "./host/sakha-runtime-config.js";
export { emptyPluginConfigSchema } from "./host/sakha-runtime-memory.js";
export {
  buildActiveMemoryPromptSection,
  getMemoryCapabilityRegistration,
  listActiveMemoryPublicArtifacts,
} from "./host/sakha-runtime-memory.js";
export { parseAgentSessionKey } from "./host/sakha-runtime-agent.js";
export type { SakhaConfig } from "./host/sakha-runtime-config.js";
export type { MemoryCitationsMode } from "./host/sakha-runtime-config.js";
export type {
  MemoryFlushPlan,
  MemoryFlushPlanResolver,
  MemoryPluginCapability,
  MemoryPluginPublicArtifact,
  MemoryPluginPublicArtifactsProvider,
  MemoryPluginRuntime,
  MemoryPromptSectionBuilder,
} from "./host/sakha-runtime-memory.js";
export type { SakhaPluginApi } from "./host/sakha-runtime-memory.js";
