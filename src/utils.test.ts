// Tests shared utility helpers used by CLI and runtime modules.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { MAX_TIMER_TIMEOUT_MS } from "./shared/number-coercion.js";
import { withTempDir } from "./test-helpers/temp-dir.js";
import { withEnv } from "./test-utils/env.js";
import {
  CONFIG_DIR,
  ensureDir,
  pinConfigDir,
  resolveConfigDir,
  resolveHomeDir,
  resolveUserPath,
  shortenHomeInString,
  shortenHomePath,
  sleep,
} from "./utils.js";

describe("ensureDir", () => {
  it("creates nested directory", async () => {
    await withTempDir({ prefix: "sakha-test-" }, async (tmp) => {
      const target = path.join(tmp, "nested", "dir");
      await ensureDir(target);
      expect(fs.existsSync(target)).toBe(true);
    });
  });
});

describe("sleep", () => {
  it("resolves after delay using fake timers", async () => {
    vi.useFakeTimers();
    try {
      const promise = sleep(1000);
      vi.advanceTimersByTime(1000);
      await expect(promise).resolves.toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });

  it("clamps oversized sleep delays before scheduling", async () => {
    vi.useFakeTimers();
    const setTimeoutSpy = vi.spyOn(globalThis, "setTimeout");
    try {
      const promise = sleep(Number.MAX_SAFE_INTEGER);

      expect(setTimeoutSpy).toHaveBeenCalledWith(expect.any(Function), MAX_TIMER_TIMEOUT_MS);

      vi.advanceTimersByTime(MAX_TIMER_TIMEOUT_MS);
      await expect(promise).resolves.toBeUndefined();
    } finally {
      setTimeoutSpy.mockRestore();
      vi.useRealTimers();
    }
  });
});

describe("resolveConfigDir", () => {
  it("prefers ~/.sakha when legacy dir is missing", async () => {
    await withTempDir({ prefix: "sakha-config-dir-" }, async (root) => {
      const newDir = path.join(root, ".sakha");
      await fs.promises.mkdir(newDir, { recursive: true });
      const resolved = resolveConfigDir({} as NodeJS.ProcessEnv, () => root);
      expect(resolved).toBe(newDir);
    });
  });

  it("expands SAKHA_STATE_DIR using the provided env", () => {
    const env = {
      HOME: "/tmp/sakha-home",
      SAKHA_STATE_DIR: "~/state",
    } as NodeJS.ProcessEnv;

    expect(resolveConfigDir(env)).toBe(path.resolve("/tmp/sakha-home", "state"));
  });

  it("falls back to the config file directory when only SAKHA_CONFIG_PATH is set", () => {
    const env = {
      HOME: "/tmp/sakha-home",
      SAKHA_CONFIG_PATH: "~/profiles/dev/sakha.json",
    } as NodeJS.ProcessEnv;

    expect(resolveConfigDir(env)).toBe(path.resolve("/tmp/sakha-home", "profiles", "dev"));
  });

  it("re-pins the exported configuration root after startup environment selection", () => {
    const originalConfigDir = CONFIG_DIR;
    const selectedConfigDir = path.resolve("/tmp/sakha-selected-config-root");
    try {
      expect(
        pinConfigDir({
          SAKHA_STATE_DIR: selectedConfigDir,
          SAKHA_TEST_FAST: "1",
        }),
      ).toBe(selectedConfigDir);
      expect(CONFIG_DIR).toBe(selectedConfigDir);
    } finally {
      pinConfigDir({
        SAKHA_STATE_DIR: originalConfigDir,
        SAKHA_TEST_FAST: "1",
      });
    }
  });
});

describe("resolveHomeDir", () => {
  it("prefers SAKHA_HOME over HOME", () => {
    withEnv({ SAKHA_HOME: "/srv/sakha-home", HOME: "/home/other" }, () => {
      expect(resolveHomeDir()).toBe(path.resolve("/srv/sakha-home"));
    });
  });
});

describe("shortenHomePath", () => {
  it("uses $SAKHA_HOME prefix when SAKHA_HOME is set", () => {
    withEnv({ SAKHA_HOME: "/srv/sakha-home", HOME: "/home/other" }, () => {
      expect(shortenHomePath(`${path.resolve("/srv/sakha-home")}/.sakha/sakha.json`)).toBe(
        "$SAKHA_HOME/.sakha/sakha.json",
      );
    });
  });
});

describe("shortenHomeInString", () => {
  it("uses $SAKHA_HOME replacement when SAKHA_HOME is set", () => {
    withEnv({ SAKHA_HOME: "/srv/sakha-home", HOME: "/home/other" }, () => {
      expect(
        shortenHomeInString(`config: ${path.resolve("/srv/sakha-home")}/.sakha/sakha.json`),
      ).toBe("config: $SAKHA_HOME/.sakha/sakha.json");
    });
  });
});

describe("resolveUserPath", () => {
  it("expands ~ to home dir", () => {
    expect(resolveUserPath("~", {}, () => "/Users/thoffman")).toBe(path.resolve("/Users/thoffman"));
  });

  it("expands ~/ to home dir", () => {
    expect(resolveUserPath("~/sakha", {}, () => "/Users/thoffman")).toBe(
      path.resolve("/Users/thoffman", "sakha"),
    );
  });

  it("resolves relative paths", () => {
    expect(resolveUserPath("tmp/dir")).toBe(path.resolve("tmp/dir"));
  });

  it("prefers SAKHA_HOME for tilde expansion", () => {
    withEnv({ SAKHA_HOME: "/srv/sakha-home", HOME: "/home/other" }, () => {
      expect(resolveUserPath("~/sakha")).toBe(path.resolve("/srv/sakha-home", "sakha"));
    });
  });

  it("uses the provided env for tilde expansion", () => {
    const env = {
      HOME: "/tmp/sakha-home",
      SAKHA_HOME: "/srv/sakha-home",
    } as NodeJS.ProcessEnv;

    expect(resolveUserPath("~/sakha", env)).toBe(path.resolve("/srv/sakha-home", "sakha"));
  });

  it("keeps blank paths blank", () => {
    expect(resolveUserPath("")).toBe("");
    expect(resolveUserPath("   ")).toBe("");
  });

  it("returns empty string for undefined/null input", () => {
    expect(resolveUserPath(undefined as unknown as string)).toBe("");
    expect(resolveUserPath(null as unknown as string)).toBe("");
  });
});
