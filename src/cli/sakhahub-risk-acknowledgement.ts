import { sanitizeTerminalText } from "../../packages/terminal-core/src/safe-text.js";
import type { SakhaHubRiskAcknowledgementRequest } from "../infra/sakhahub-install-trust.js";
import { promptText, promptYesNo } from "./prompt.js";

export type SakhaHubRiskAcknowledgementCliOptions = {
  acknowledgeSakhaHubRisk?: boolean;
};

function canPromptForSakhaHubRisk(): boolean {
  return process.stdin.isTTY && process.stdout.isTTY;
}

export function resolveSakhaHubRiskAcknowledgementCliOptions(params: {
  acknowledgeSakhaHubRisk?: boolean;
  action: "installing" | "updating";
  allowPrompt?: boolean;
}): SakhaHubRiskAcknowledgementCliOptions & {
  onSakhaHubRisk?: (request: SakhaHubRiskAcknowledgementRequest) => Promise<boolean>;
} {
  return {
    acknowledgeSakhaHubRisk: params.acknowledgeSakhaHubRisk,
    onSakhaHubRisk:
      params.acknowledgeSakhaHubRisk || params.allowPrompt === false || !canPromptForSakhaHubRisk()
        ? undefined
        : async (request) => {
            const packageName = sanitizeTerminalText(request.packageName);
            const releaseLabel = `${packageName}@${sanitizeTerminalText(request.version)}`;
            if (request.acknowledgementKind === "type-package") {
              const answer = await promptText(
                `type: '${packageName}' to ${params.action === "installing" ? "install" : "update"} anyway\n> `,
              );
              return answer.trim() === packageName;
            }
            return await promptYesNo(
              `${params.action === "installing" ? "Install" : "Update"} SakhaHub package "${releaseLabel}" after reviewing the warning above?`,
            );
          },
  };
}
