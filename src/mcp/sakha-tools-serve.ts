/**
 * Standalone MCP server for selected built-in Sakha tools.
 *
 * Run via: node --import tsx src/mcp/sakha-tools-serve.ts
 * Or: bun src/mcp/sakha-tools-serve.ts
 */
import { pathToFileURL } from "node:url";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import type { AnyAgentTool } from "../agents/tools/common.js";
import { createCronTool } from "../agents/tools/cron-tool.js";
import { formatErrorMessage } from "../infra/errors.js";
import { connectToolsMcpServerToStdio, createToolsMcpServer } from "./tools-stdio-server.js";

export const SAKHA_TOOLS_MCP_AGENT_SESSION_KEY_ENV = "SAKHA_TOOLS_MCP_AGENT_SESSION_KEY";

export function resolveSakhaToolsMcpAgentSessionKey(
  env: NodeJS.ProcessEnv = process.env,
): string | undefined {
  return env[SAKHA_TOOLS_MCP_AGENT_SESSION_KEY_ENV]?.trim() || undefined;
}

export function resolveSakhaToolsForMcp(
  params: {
    agentSessionKey?: string;
  } = {},
): AnyAgentTool[] {
  const agentSessionKey = (params.agentSessionKey ?? resolveSakhaToolsMcpAgentSessionKey())?.trim();
  if (!agentSessionKey) {
    throw new Error(`${SAKHA_TOOLS_MCP_AGENT_SESSION_KEY_ENV} is required`);
  }
  return [createCronTool({ agentSessionKey, creatorToolAllowlist: [{ name: "cron" }] })];
}

function createSakhaToolsMcpServer(
  params: {
    tools?: AnyAgentTool[];
  } = {},
): Server {
  const tools = params.tools ?? resolveSakhaToolsForMcp();
  return createToolsMcpServer({ name: "sakha-tools", tools });
}

async function serveSakhaToolsMcp(): Promise<void> {
  const server = createSakhaToolsMcpServer();
  await connectToolsMcpServerToStdio(server);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  serveSakhaToolsMcp().catch((err: unknown) => {
    process.stderr.write(`sakha-tools-serve: ${formatErrorMessage(err)}\n`);
    process.exit(1);
  });
}
