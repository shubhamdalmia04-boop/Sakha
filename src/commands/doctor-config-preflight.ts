/** Config preflight for doctor: legacy config/state migration, recovery, and snapshot loading. */
import fs from "node:fs/promises";
import path from "node:path";
import { note } from "../../packages/terminal-core/src/note.js";
import {
  readConfigFileSnapshot,
  recoverConfigFromJsonRootSuffix,
  recoverConfigFromLastKnownGood,
} from "../config/io.js";
import { formatConfigIssueLines } from "../config/issue-format.js";
import type { ConfigFileSnapshot, LegacyConfigIssue } from "../config/types.js";
import type { SakhaConfig } from "../config/types.sakha.js";
import { isTruthyEnvValue } from "../infra/env.js";
import { createLazyRuntimeModule } from "../shared/lazy-runtime.js";
import { resolveHomeDir } from "../utils.js";
import { noteIncludeConfinementWarning } from "./doctor-config-analysis.js";
import { findDoctorLegacyConfigIssues } from "./doctor/shared/legacy-config-issues.js";
import { resolveStateMigrationConfigInput } from "./doctor/shared/legacy-config-state-migration-input.js";

const loadDoctorStateMigrations = createLazyRuntimeModule(
  () => import("./doctor-state-migrations.js"),
);

const loadDoctorCron = createLazyRuntimeModule(() => import("./doctor/cron/index.js"));

async function maybeMigrateLegacyConfig(): Promise<string[]> {
  const changes: string[] = [];
  const home = resolveHomeDir();
  if (!home) {
    return changes;
  }

  const targetDir = path.join(home, ".sakha");
  const targetPath = path.join(targetDir, "sakha.json");
  try {
    await fs.access(targetPath);
    return changes;
  } catch {
    // missing config
  }

  const legacyCandidates = [path.join(home, ".clawdbot", "clawdbot.json")];

  let legacyPath: string | null = null;
  for (const candidate of legacyCandidates) {
    try {
      await fs.access(candidate);
      legacyPath = candidate;
      break;
    } catch {
      // continue
    }
  }
  if (!legacyPath) {
    return changes;
  }

  await fs.mkdir(targetDir, { recursive: true });
  try {
    await fs.copyFile(legacyPath, targetPath, fs.constants.COPYFILE_EXCL);
    changes.push(`Migrated legacy config: ${legacyPath} -> ${targetPath}`);
  } catch {
    // If it already exists, skip silently.
  }

  return changes;
}

export type DoctorConfigPreflightResult = {
  snapshot: Awaited<ReturnType<typeof readConfigFileSnapshot>>;
  baseConfig: SakhaConfig;
};

function collectDoctorLegacyIssues(
  snapshot: Awaited<ReturnType<typeof readConfigFileSnapshot>>,
): LegacyConfigIssue[] {
  if (!snapshot.exists) {
    return [];
  }
  const resolvedRaw = snapshot.sourceConfig ?? snapshot.config ?? {};
  const sourceRaw = snapshot.parsed ?? resolvedRaw;
  return findDoctorLegacyConfigIssues(resolvedRaw, sourceRaw);
}

function addDoctorLegacyIssues(
  snapshot: Awaited<ReturnType<typeof readConfigFileSnapshot>>,
): Awaited<ReturnType<typeof readConfigFileSnapshot>> {
  const legacyIssues = collectDoctorLegacyIssues(snapshot);
  if (legacyIssues.length === 0) {
    return snapshot;
  }
  return { ...snapshot, legacyIssues };
}

/** Returns true during updater-managed config rewrites where plugin validation may be stale. */
export function shouldSkipPluginValidationForDoctorConfigPreflight(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  return isTruthyEnvValue(env.SAKHA_UPDATE_IN_PROGRESS);
}

function noteStateMigrationResult(result: { changes: string[]; warnings: string[] }): void {
  if (result.changes.length > 0) {
    note(result.changes.map((entry) => `- ${entry}`).join("\n"), "Doctor changes");
  }
  if (result.warnings.length > 0) {
    note(result.warnings.map((entry) => `- ${entry}`).join("\n"), "Doctor warnings");
  }
}

/**
 * Runs early doctor config checks before the main config repair flow.
 *
 * It may migrate legacy state/config paths, recover corrupt target config when requested, and
 * returns the best-effort config snapshot used by later doctor checks.
 */
export async function runDoctorConfigPreflight(
  options: {
    migrateState?: boolean;
    migrateLegacyConfig?: boolean;
    repairPrefixedConfig?: boolean;
    recoverCorruptTargetStore?: boolean;
    invalidConfigNote?: string | false;
    beforeStateMigrations?: (snapshot?: ConfigFileSnapshot) => Promise<boolean>;
  } = {},
): Promise<DoctorConfigPreflightResult> {
  const stateMigrations =
    options.migrateState !== false ? await loadDoctorStateMigrations() : undefined;
  // The gateway uses this last-moment guard to ensure its prepared config did not change before
  // any automatic migration mutates state. A rejected guard skips every state migration stage.
  const stateMigrationsAllowed =
    stateMigrations === undefined ||
    options.beforeStateMigrations === undefined ||
    (await options.beforeStateMigrations());
  if (stateMigrations && stateMigrationsAllowed) {
    const { autoMigrateLegacyStateDir, migrateLegacyAgentSqliteFiles } = stateMigrations;
    const stateDirResult = await autoMigrateLegacyStateDir({ env: process.env });
    noteStateMigrationResult(stateDirResult);

    // Ran after the directory-level migration above: that migration moves/merges the state
    // *directory* (~/.openclaw -> ~/.sakha), but a prior ditto-based copy of that directory
    // preserved old per-file database names (openclaw*.sqlite) verbatim inside the new
    // directory, so runtime code resolving the new sakha*.sqlite filenames silently bootstrapped
    // fresh empty databases next to the real ones. See legacy-agent-sqlite-migration.ts.
    const home = resolveHomeDir();
    if (home) {
      const sqliteResult = migrateLegacyAgentSqliteFiles(path.join(home, ".sakha"));
      noteStateMigrationResult(sqliteResult);
      const voiceCallsDir = path.join(home, ".sakha", "voice-calls");
      try {
        await fs.access(voiceCallsDir);
        noteStateMigrationResult(migrateLegacyAgentSqliteFiles(voiceCallsDir));
      } catch {
        // No isolated voice-calls state root on this install - nothing to migrate.
      }
    }
  }

  if (options.migrateLegacyConfig !== false) {
    const legacyConfigChanges = await maybeMigrateLegacyConfig();
    if (legacyConfigChanges.length > 0) {
      note(legacyConfigChanges.map((entry) => `- ${entry}`).join("\n"), "Doctor changes");
    }
  }

  const readOptions = {
    skipPluginValidation: shouldSkipPluginValidationForDoctorConfigPreflight(),
  };
  let snapshot = addDoctorLegacyIssues(await readConfigFileSnapshot(readOptions));
  if (options.repairPrefixedConfig === true && snapshot.exists && !snapshot.valid) {
    if (await recoverConfigFromJsonRootSuffix(snapshot)) {
      note("Removed non-JSON prefix from sakha.json; original saved as .clobbered.*.", "Config");
      snapshot = addDoctorLegacyIssues(await readConfigFileSnapshot(readOptions));
    } else if (
      await recoverConfigFromLastKnownGood({ snapshot, reason: "doctor-invalid-config" })
    ) {
      note("Restored sakha.json from last-known-good; original saved as .clobbered.*.", "Config");
      snapshot = addDoctorLegacyIssues(await readConfigFileSnapshot(readOptions));
    }
  }
  const invalidConfigNote =
    options.invalidConfigNote ?? "Config invalid; doctor will run with best-effort config.";
  if (
    invalidConfigNote &&
    snapshot.exists &&
    !snapshot.valid &&
    snapshot.legacyIssues.length === 0
  ) {
    note(invalidConfigNote, "Config");
    noteIncludeConfinementWarning(snapshot);
  }

  const warnings = snapshot.warnings ?? [];
  if (warnings.length > 0) {
    note(formatConfigIssueLines(warnings, "-").join("\n"), "Config warnings");
  }

  const baseConfig = snapshot.sourceConfig ?? snapshot.config ?? {};
  const stateMigrationInput = resolveStateMigrationConfigInput({ snapshot, baseConfig });
  const configStateMigrationsAllowed =
    stateMigrations !== undefined &&
    stateMigrationsAllowed &&
    (options.beforeStateMigrations === undefined ||
      (await options.beforeStateMigrations(snapshot)));
  if (stateMigrations && configStateMigrationsAllowed) {
    const {
      autoMigrateLegacyState,
      autoMigrateLegacyPluginDoctorState,
      autoMigrateLegacyTaskStateSidecars,
    } = stateMigrations;
    if (stateMigrationInput) {
      if (stateMigrationInput.cfg) {
        const { repairLegacyCronStoreWithoutPrompt } = await loadDoctorCron();
        const cronResult = await repairLegacyCronStoreWithoutPrompt({
          cfg: stateMigrationInput.cfg,
        });
        noteStateMigrationResult(cronResult);
        noteStateMigrationResult(
          await autoMigrateLegacyState({
            cfg: stateMigrationInput.cfg,
            ...(stateMigrationInput.pluginDoctorConfig
              ? { pluginDoctorConfig: stateMigrationInput.pluginDoctorConfig }
              : {}),
            env: process.env,
            recoverCorruptTargetStore: options.recoverCorruptTargetStore,
          }),
        );
      } else if (stateMigrationInput.pluginDoctorConfig) {
        noteStateMigrationResult(
          await autoMigrateLegacyPluginDoctorState({
            config: stateMigrationInput.pluginDoctorConfig,
            env: process.env,
          }),
        );
        noteStateMigrationResult(await autoMigrateLegacyTaskStateSidecars({ env: process.env }));
      }
    } else {
      noteStateMigrationResult(await autoMigrateLegacyTaskStateSidecars({ env: process.env }));
    }
  }

  return {
    snapshot,
    baseConfig,
  };
}
