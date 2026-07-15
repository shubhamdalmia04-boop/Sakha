// Daemon restart log tests cover restart log formatting and filtering.
import { describe, expect, it } from "vitest";
import {
  GATEWAY_RESTART_LOG_FILENAME,
  renderCmdRestartLogSetup,
  renderPosixRestartLogSetup,
  resolveGatewayLogPaths,
  resolveGatewayRestartLogPath,
  resolveGatewaySupervisorLogPaths,
} from "./restart-logs.js";

describe("restart log conventions", () => {
  it("resolves profile-aware gateway logs and restart attempts together", () => {
    const env = {
      HOME: "/Users/test",
      SAKHA_PROFILE: "work",
    };

    expect(resolveGatewayLogPaths(env)).toEqual({
      logDir: "/Users/test/.sakha-work/logs",
      stdoutPath: "/Users/test/.sakha-work/logs/gateway.log",
      stderrPath: "/Users/test/.sakha-work/logs/gateway.err.log",
    });
    expect(resolveGatewayRestartLogPath(env)).toBe(
      `/Users/test/.sakha-work/logs/${GATEWAY_RESTART_LOG_FILENAME}`,
    );
  });

  it("honors SAKHA_STATE_DIR for restart attempts", () => {
    const env = {
      HOME: "/Users/test",
      SAKHA_STATE_DIR: "/tmp/sakha-state",
    };

    expect(resolveGatewayRestartLogPath(env)).toBe(
      `/tmp/sakha-state/logs/${GATEWAY_RESTART_LOG_FILENAME}`,
    );
  });

  it("keeps macOS LaunchAgent stdout outside the state directory", () => {
    const env = {
      HOME: "/Users/test",
      SAKHA_STATE_DIR: "/Volumes/External/sakha",
    };

    expect(resolveGatewaySupervisorLogPaths(env, { platform: "darwin" })).toEqual({
      logDir: "/Users/test/Library/Logs/sakha",
      stdoutPath: "/Users/test/Library/Logs/sakha/gateway.log",
      stderrPath: "/Users/test/Library/Logs/sakha/gateway.err.log",
    });
    expect(resolveGatewayRestartLogPath(env)).toBe(
      `/Volumes/External/sakha/logs/${GATEWAY_RESTART_LOG_FILENAME}`,
    );
  });

  it("keeps macOS LaunchAgent logs profile-aware in the shared user log directory", () => {
    const env = {
      HOME: "/Users/test",
      SAKHA_PROFILE: "work",
    };

    expect(resolveGatewaySupervisorLogPaths(env, { platform: "darwin" })).toEqual({
      logDir: "/Users/test/Library/Logs/sakha",
      stdoutPath: "/Users/test/Library/Logs/sakha/gateway-work.log",
      stderrPath: "/Users/test/Library/Logs/sakha/gateway-work.err.log",
    });
  });

  it("renders best-effort POSIX log setup with escaped paths", () => {
    const setup = renderPosixRestartLogSetup({
      HOME: "/Users/test's",
    });

    expect(setup).toContain(
      "if mkdir -p '/Users/test'\\''s/.sakha/logs' 2>/dev/null && : >>'/Users/test'\\''s/.sakha/logs/gateway-restart.log' 2>/dev/null; then",
    );
    expect(setup).toContain("exec >>'/Users/test'\\''s/.sakha/logs/gateway-restart.log' 2>&1");
  });

  it("renders CMD log setup with quoted paths", () => {
    const setup = renderCmdRestartLogSetup({
      USERPROFILE: "C:\\Users\\Test User",
    });

    expect(setup.quotedLogPath).toBe('"C:\\Users\\Test User/.sakha/logs/gateway-restart.log"');
    expect(setup.lines).toContain(
      'if not exist "C:\\Users\\Test User/.sakha/logs" mkdir "C:\\Users\\Test User/.sakha/logs" >nul 2>&1',
    );
  });
});
