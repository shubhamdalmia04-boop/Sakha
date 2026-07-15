/** ACP protocol helpers and Sakha agent identity metadata. */
export { normalizeAcpProvenanceMode } from "@sakha/acp-core/types";
import { VERSION } from "../version.js";

/** ACP agent identity advertised during protocol initialization. */
export const ACP_AGENT_INFO = {
  name: "sakha-acp",
  title: "Sakha ACP Gateway",
  version: VERSION,
};
