// Commander wiring for `sakha update`, its status/finalize subcommands, and help text.
import type { Command } from "commander";
import { formatDocsLink } from "../../packages/terminal-core/src/links.js";
import { theme } from "../../packages/terminal-core/src/theme.js";
import { defaultRuntime } from "../runtime.js";
import { inheritOptionFromParent } from "./command-options.js";
import { formatHelpExamples } from "./help-format.js";
import type {
  UpdateCommandOptions,
  UpdateFinalizeOptions,
  UpdateStatusOptions,
  UpdateWizardOptions,
} from "./update-cli/shared.js";
import { updateStatusCommand } from "./update-cli/status.js";
import { updateCommand, updateFinalizeCommand } from "./update-cli/update-command.js";
import { updateWizardCommand } from "./update-cli/wizard.js";

export { updateCommand, updateFinalizeCommand, updateStatusCommand, updateWizardCommand };
export type {
  UpdateCommandOptions,
  UpdateFinalizeOptions,
  UpdateStatusOptions,
  UpdateWizardOptions,
};

function inheritedUpdateJson(command?: Command): boolean {
  return Boolean(inheritOptionFromParent<boolean>(command, "json"));
}

function inheritedUpdateTimeout(
  opts: { timeout?: unknown },
  command?: Command,
): string | undefined {
  const timeout = opts.timeout as string | undefined;
  if (timeout) {
    return timeout;
  }
  return inheritOptionFromParent<string>(command, "timeout");
}

type CommanderUpdateOptions = Record<string, unknown> & {
  acknowledgeSakhahubRisk?: boolean;
  acknowledgeSakhaHubRisk?: boolean;
  channel?: string;
  dryRun?: boolean;
  json?: boolean;
  restart?: boolean;
  tag?: string;
  timeout?: string;
  yes?: boolean;
};

function normalizeCommanderSakhaHubRiskOption(opts: CommanderUpdateOptions): boolean {
  return opts.acknowledgeSakhahubRisk === true || opts.acknowledgeSakhaHubRisk === true;
}

function inheritedUpdateSakhaHubRisk(command?: Command): boolean {
  return Boolean(
    inheritOptionFromParent<boolean>(command, "acknowledgeSakhahubRisk") ??
    inheritOptionFromParent<boolean>(command, "acknowledgeSakhaHubRisk"),
  );
}

function registerUpdateFinalizationCommand(update: Command, name: string, hidden: boolean) {
  const command = update.command(name, { hidden });
  command
    .description("Repair post-update doctor and plugin convergence")
    .option("--json", "Output result as JSON", false)
    .option("--channel <stable|beta|dev>", "Persist update channel before repair")
    .option("--timeout <seconds>", "Timeout for update repair steps in seconds (default: 1800)")
    .option("--yes", "Skip confirmation prompts (non-interactive)", false)
    .option(
      "--acknowledge-sakhahub-risk",
      "Acknowledge SakhaHub release trust warnings during post-update plugin sync",
      false,
    )
    .option("--no-restart", "Accepted for update command parity; repair never restarts")
    .addHelpText(
      "after",
      () =>
        `\n${theme.heading("Examples:")}\n${formatHelpExamples([
          ["sakha update repair", "Rerun post-update doctor and plugin convergence."],
          ["sakha update repair --channel beta", "Repair against the beta update channel."],
          ["sakha update repair --json", "JSON output for automation."],
        ])}\n\n${theme.heading("Notes:")}\n${theme.muted(
          "- Repairs post-update plugin state after the core package already changed",
        )}\n${theme.muted("- Runs doctor repair and plugin convergence, but never restarts the Gateway")}\n\n${theme.muted(
          "Docs:",
        )} ${formatDocsLink("/cli/update", "docs.sakha.ai/cli/update")}`,
    )
    .action(async (opts, actionCommand) => {
      try {
        await updateFinalizeCommand({
          json: Boolean(opts.json) || inheritedUpdateJson(actionCommand),
          channel: opts.channel as string | undefined,
          timeout: inheritedUpdateTimeout(opts, actionCommand),
          yes: Boolean(opts.yes),
          restart: false,
          acknowledgeSakhaHubRisk:
            normalizeCommanderSakhaHubRiskOption(opts) ||
            inheritedUpdateSakhaHubRisk(actionCommand),
        });
      } catch (err) {
        defaultRuntime.error(String(err));
        defaultRuntime.exit(1);
      }
    });
}

/** Attach the update command group to the root CLI. */
export function registerUpdateCli(program: Command) {
  program.enablePositionalOptions();
  const update = program
    .command("update")
    .description("Update Sakha and inspect update channel status")
    .option("--json", "Output result as JSON", false)
    .option("--no-restart", "Skip restarting the gateway service after a successful update")
    .option("--dry-run", "Preview update actions without making changes", false)
    .option("--channel <stable|beta|dev>", "Persist update channel (git + npm)")
    .option(
      "--tag <dist-tag|version|spec>",
      "Override the package target for this update (dist-tag, version, or package spec)",
    )
    .option("--timeout <seconds>", "Timeout for each update step in seconds (default: 1800)")
    .option("--yes", "Skip confirmation prompts (non-interactive)", false)
    .option(
      "--acknowledge-sakhahub-risk",
      "Acknowledge SakhaHub release trust warnings during post-update plugin sync",
      false,
    )
    .addHelpText("after", () => {
      const examples = [
        ["sakha update", "Update a source checkout (git)"],
        ["sakha update --channel beta", "Switch to beta channel (git + npm)"],
        ["sakha update --channel dev", "Switch to dev channel (git + npm)"],
        ["sakha update --tag beta", "One-off update to a dist-tag or version"],
        ["sakha update --tag main", "One-off package update from GitHub main"],
        ["sakha update --dry-run", "Preview actions without changing anything"],
        ["sakha update --no-restart", "Update without restarting the service"],
        ["sakha update --json", "Output result as JSON"],
        ["sakha update --yes", "Non-interactive (accept downgrade prompts)"],
        ["sakha update repair", "Repair stranded post-update plugin state"],
        ["sakha update --acknowledge-sakhahub-risk", "Acknowledge SakhaHub plugin trust warnings"],
        ["sakha update wizard", "Interactive update wizard"],
        ["sakha --update", "Shorthand for sakha update"],
      ] as const;
      const fmtExamples = examples
        .map(([cmd, desc]) => `  ${theme.command(cmd)} ${theme.muted(`# ${desc}`)}`)
        .join("\n");
      return `
${theme.heading("What this does:")}
  - Git checkouts: fetches, rebases, installs deps, builds, and runs doctor
  - npm installs: updates via detected package manager

${theme.heading("Switch channels:")}
  - Use --channel stable|beta|dev to persist the update channel in config
  - Run sakha update status to see the active channel and source
  - Use --tag <dist-tag|version|spec> for a one-off package update without persisting
  - Use --tag main for a one-off package update from GitHub main

${theme.heading("Non-interactive:")}
  - Use --yes to accept downgrade prompts
  - Use --acknowledge-sakhahub-risk only after reviewing SakhaHub plugin trust warnings
  - Combine with --channel/--tag/--no-restart/--json/--timeout as needed
  - Use --dry-run to preview actions without writing config/installing/restarting

${theme.heading("Examples:")}
${fmtExamples}

${theme.heading("Notes:")}
  - Switch channels with --channel stable|beta|dev
  - For global installs: auto-updates via detected package manager when possible (see docs/install/updating.md)
  - Downgrades require confirmation (can break configuration)
  - Skips update if the working directory has uncommitted changes

${theme.muted("Docs:")} ${formatDocsLink("/cli/update", "docs.sakha.ai/cli/update")}`;
    })
    .action(async (opts: CommanderUpdateOptions) => {
      try {
        await updateCommand({
          json: Boolean(opts.json),
          restart: Boolean(opts.restart),
          dryRun: Boolean(opts.dryRun),
          channel: opts.channel,
          tag: opts.tag,
          timeout: opts.timeout,
          yes: Boolean(opts.yes),
          acknowledgeSakhaHubRisk: normalizeCommanderSakhaHubRiskOption(opts),
        });
      } catch (err) {
        defaultRuntime.error(String(err));
        defaultRuntime.exit(1);
      }
    });

  registerUpdateFinalizationCommand(update, "repair", false);
  registerUpdateFinalizationCommand(update, "finalize", true);

  update
    .command("wizard")
    .description("Interactive update wizard")
    .option("--timeout <seconds>", "Timeout for each update step in seconds (default: 1800)")
    .addHelpText(
      "after",
      `\n${theme.muted("Docs:")} ${formatDocsLink("/cli/update", "docs.sakha.ai/cli/update")}\n`,
    )
    .action(async (opts, command) => {
      try {
        await updateWizardCommand({
          timeout: inheritedUpdateTimeout(opts, command),
        });
      } catch (err) {
        defaultRuntime.error(String(err));
        defaultRuntime.exit(1);
      }
    });

  update
    .command("status")
    .description("Show update channel and version status")
    .option("--json", "Output result as JSON", false)
    .option("--timeout <seconds>", "Timeout for update checks in seconds (default: 3)")
    .addHelpText(
      "after",
      () =>
        `\n${theme.heading("Examples:")}\n${formatHelpExamples([
          ["sakha update status", "Show channel + version status."],
          ["sakha update status --json", "JSON output."],
          ["sakha update status --timeout 10", "Custom timeout."],
        ])}\n\n${theme.heading("Notes:")}\n${theme.muted(
          "- Shows current update channel (stable/beta/dev) and source",
        )}\n${theme.muted("- Includes git tag/branch/SHA for source checkouts")}\n\n${theme.muted(
          "Docs:",
        )} ${formatDocsLink("/cli/update", "docs.sakha.ai/cli/update")}`,
    )
    .action(async (opts, command) => {
      try {
        await updateStatusCommand({
          json: Boolean(opts.json) || inheritedUpdateJson(command),
          timeout: inheritedUpdateTimeout(opts, command),
        });
      } catch (err) {
        defaultRuntime.error(String(err));
        defaultRuntime.exit(1);
      }
    });
}
