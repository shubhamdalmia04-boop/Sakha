// Memory Core plugin module implements public artifacts behavior.
import {
  listMemoryHostPublicArtifacts,
  type MemoryPluginPublicArtifact,
} from "sakha/plugin-sdk/memory-host-core";
import type { SakhaConfig } from "../api.js";

export async function listMemoryCorePublicArtifacts(params: {
  cfg: SakhaConfig;
}): Promise<MemoryPluginPublicArtifact[]> {
  return await listMemoryHostPublicArtifacts(params);
}
