// Legacy sakhabot command namespace kept for QR/linking aliases.
import type { Command } from "commander";
import { formatDocsLink } from "../../packages/terminal-core/src/links.js";
import { theme } from "../../packages/terminal-core/src/theme.js";
import { registerQrCli } from "./qr-cli.js";

export function registerSakhabotCli(program: Command) {
  const sakhabot = program
    .command("sakhabot")
    .description("Legacy sakhabot command aliases")
    .addHelpText(
      "after",
      () =>
        `\n${theme.muted("Docs:")} ${formatDocsLink("/cli/sakhabot", "docs.sakha.ai/cli/sakhabot")}\n`,
    );
  registerQrCli(sakhabot);
}
