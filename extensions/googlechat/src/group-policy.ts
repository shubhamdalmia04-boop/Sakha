// Googlechat plugin module implements group policy behavior.
import { resolveChannelGroupRequireMention } from "sakha/plugin-sdk/channel-policy";
import type { SakhaConfig } from "sakha/plugin-sdk/core";

type GoogleChatGroupContext = {
  cfg: SakhaConfig;
  accountId?: string | null;
  groupId?: string | null;
};

export function resolveGoogleChatGroupRequireMention(params: GoogleChatGroupContext): boolean {
  return resolveChannelGroupRequireMention({
    cfg: params.cfg,
    channel: "googlechat",
    groupId: params.groupId,
    accountId: params.accountId,
  });
}
