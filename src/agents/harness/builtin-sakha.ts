/**
 * Built-in Sakha harness registration.
 *
 * Harness selection uses this factory to expose the embedded Sakha runtime
 * through the same AgentHarness contract as external harness plugins.
 */
import { SAKHA_EMBEDDED_CONTEXT_ENGINE_HOST } from "../../context-engine/host-compat.js";
import { runEmbeddedAttempt } from "../embedded-agent-runner/run/attempt.js";
import type { AgentHarness } from "./types.js";

/** Creates the built-in harness backed by the embedded Sakha agent runner. */
export function createSakhaAgentHarness(): AgentHarness {
  return {
    id: "sakha",
    label: "Sakha embedded agent",
    contextEngineHostCapabilities: SAKHA_EMBEDDED_CONTEXT_ENGINE_HOST.capabilities,
    supports: () => ({ supported: true, priority: 0 }),
    runAttempt: runEmbeddedAttempt,
  };
}
