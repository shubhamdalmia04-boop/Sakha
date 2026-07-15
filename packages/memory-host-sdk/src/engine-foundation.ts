// Real workspace contract for memory engine foundation concerns.

export {
  resolveAgentContextLimits,
  resolveAgentDir,
  resolveAgentWorkspaceDir,
  resolveDefaultAgentId,
  resolveSessionAgentId,
} from "./host/sakha-runtime-agent.js";
export {
  resolveMemorySearchConfig,
  resolveMemorySearchSyncConfig,
  type ResolvedMemorySearchConfig,
  type ResolvedMemorySearchSyncConfig,
} from "./host/sakha-runtime-agent.js";
export { parseDurationMs } from "./host/sakha-runtime-config.js";
export { loadConfig } from "./host/sakha-runtime-config.js";
export { resolveStateDir } from "./host/sakha-runtime-config.js";
export { resolveSessionTranscriptsDirForAgent } from "./host/sakha-runtime-config.js";
export {
  hasConfiguredSecretInput,
  normalizeResolvedSecretInputString,
} from "./host/sakha-runtime-config.js";
export { root } from "./host/sakha-runtime-io.js";
export { isPathInside } from "./host/fs-utils.js";
export { createSubsystemLogger } from "./host/sakha-runtime-io.js";
export { detectMime } from "./host/sakha-runtime-io.js";
export { resolveGlobalSingleton } from "./host/sakha-runtime-io.js";
export { onSessionTranscriptUpdate } from "./host/sakha-runtime-session.js";
export { splitShellArgs } from "./host/sakha-runtime-io.js";
export { runTasksWithConcurrency } from "./host/sakha-runtime-io.js";
export {
  shortenHomeInString,
  shortenHomePath,
  resolveUserPath,
  truncateUtf16Safe,
} from "./host/sakha-runtime-io.js";
export type { SakhaConfig } from "./host/sakha-runtime-config.js";
export type { SessionSendPolicyConfig } from "./host/sakha-runtime-config.js";
export type { SecretInput } from "./host/sakha-runtime-config.js";
export type {
  MemoryBackend,
  MemoryCitationsMode,
  MemoryQmdConfig,
  MemoryQmdIndexPath,
  MemoryQmdMcporterConfig,
  MemoryQmdSearchMode,
} from "./host/sakha-runtime-config.js";
export type { MemorySearchConfig } from "./host/sakha-runtime-config.js";
