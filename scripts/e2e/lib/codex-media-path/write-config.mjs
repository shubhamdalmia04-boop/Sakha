// Writes config fixtures for Codex media-path E2E scenarios.
import fs from "node:fs";
import path from "node:path";
import { readPositiveIntEnv, readTcpPortEnv } from "./limits.mjs";

function requireEnv(name) {
  const value = process.env[name];
  if (!value) {
    throw new Error(`missing ${name}`);
  }
  return value;
}

const configPath = requireEnv("SAKHA_CONFIG_PATH");
const stateDir = requireEnv("SAKHA_STATE_DIR");
const workspaceDir = requireEnv("SAKHA_TEST_WORKSPACE_DIR");
const token = requireEnv("SAKHA_GATEWAY_TOKEN");
const timeoutSeconds = readPositiveIntEnv("SAKHA_CODEX_MEDIA_PATH_TIMEOUT_SECONDS", 180);
const gatewayPort = readTcpPortEnv("PORT", 18790);

const config = {
  gateway: {
    port: gatewayPort,
    bind: "loopback",
    auth: { mode: "token", token },
    controlUi: { enabled: false },
  },
  plugins: {
    enabled: true,
    allow: ["codex"],
    entries: {
      codex: {
        enabled: true,
        config: {
          appServer: {
            mode: "yolo",
            command: "node",
            args: ["scripts/e2e/lib/codex-media-path/fake-codex-app-server.mjs"],
            requestTimeoutMs: timeoutSeconds * 1000,
            turnCompletionIdleTimeoutMs: timeoutSeconds * 1000,
          },
        },
      },
    },
  },
  agents: {
    defaults: {
      model: { primary: "codex/gpt-5.5", fallbacks: [] },
      models: {
        "codex/gpt-5.5": {
          agentRuntime: { id: "codex" },
        },
      },
      workspace: workspaceDir,
      skipBootstrap: true,
      timeoutSeconds,
      sandbox: { mode: "off" },
    },
    list: [
      {
        id: "main",
        default: true,
        model: { primary: "codex/gpt-5.5", fallbacks: [] },
        models: {
          "codex/gpt-5.5": {
            agentRuntime: { id: "codex" },
          },
        },
        workspace: workspaceDir,
      },
    ],
  },
  skills: { allowBundled: [] },
};

fs.mkdirSync(path.dirname(configPath), { recursive: true });
fs.mkdirSync(workspaceDir, { recursive: true });
fs.writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`);
fs.mkdirSync(path.join(stateDir, "logs"), { recursive: true });
