// Daemon runtime hint tests cover platform-specific daemon guidance.
import { describe, expect, it } from "vitest";
import { buildPlatformRuntimeLogHints, buildPlatformServiceStartHints } from "./runtime-hints.js";

describe("buildPlatformRuntimeLogHints", () => {
  it("renders launchd log hints on darwin", () => {
    expect(
      buildPlatformRuntimeLogHints({
        platform: "darwin",
        env: {
          HOME: "/Users/test",
          SAKHA_STATE_DIR: "/tmp/sakha-state",
          SAKHA_LOG_PREFIX: "gateway",
        },
        systemdServiceName: "sakha-gateway",
        windowsTaskName: "Sakha Gateway",
      }),
    ).toEqual([
      "Launchd stdout (if installed): /Users/test/Library/Logs/sakha/gateway.log",
      "Launchd stderr (if installed): suppressed",
      "Restart attempts: /tmp/sakha-state/logs/gateway-restart.log",
    ]);
  });

  it("renders systemd and windows hints by platform", () => {
    expect(
      buildPlatformRuntimeLogHints({
        platform: "linux",
        env: {
          SAKHA_STATE_DIR: "/tmp/sakha-state",
        },
        systemdServiceName: "sakha-gateway",
        windowsTaskName: "Sakha Gateway",
      }),
    ).toEqual([
      "Logs: journalctl --user -u sakha-gateway.service -n 200 --no-pager",
      "Restart attempts: /tmp/sakha-state/logs/gateway-restart.log",
    ]);
    expect(
      buildPlatformRuntimeLogHints({
        platform: "win32",
        env: {
          SAKHA_STATE_DIR: "/tmp/sakha-state",
        },
        systemdServiceName: "sakha-gateway",
        windowsTaskName: "Sakha Gateway",
      }),
    ).toEqual([
      'Logs: schtasks /Query /TN "Sakha Gateway" /V /FO LIST',
      "Restart attempts: /tmp/sakha-state/logs/gateway-restart.log",
    ]);
  });
});

describe("buildPlatformServiceStartHints", () => {
  it("builds platform-specific service start hints", () => {
    expect(
      buildPlatformServiceStartHints({
        platform: "darwin",
        installCommand: "sakha gateway install",
        startCommand: "sakha gateway",
        launchAgentPlistPath: "~/Library/LaunchAgents/com.sakha.gateway.plist",
        systemdServiceName: "sakha-gateway",
        windowsTaskName: "Sakha Gateway",
      }),
    ).toEqual([
      "sakha gateway install",
      "sakha gateway",
      "launchctl bootstrap gui/$UID ~/Library/LaunchAgents/com.sakha.gateway.plist",
    ]);
    expect(
      buildPlatformServiceStartHints({
        platform: "linux",
        installCommand: "sakha gateway install",
        startCommand: "sakha gateway",
        launchAgentPlistPath: "~/Library/LaunchAgents/com.sakha.gateway.plist",
        systemdServiceName: "sakha-gateway",
        windowsTaskName: "Sakha Gateway",
      }),
    ).toEqual([
      "sakha gateway install",
      "sakha gateway",
      "systemctl --user start sakha-gateway.service",
    ]);
  });
});
