// Slack API module exposes the plugin public contract.
export {
  buildComputedAccountStatusSnapshot,
  PAIRING_APPROVED_MESSAGE,
  projectCredentialSnapshotFields,
  resolveConfiguredFromRequiredCredentialStatuses,
} from "sakha/plugin-sdk/channel-status";
export { buildChannelConfigSchema, SlackConfigSchema } from "../config-api.js";
export type { ChannelMessageActionContext } from "sakha/plugin-sdk/channel-contract";
export { DEFAULT_ACCOUNT_ID } from "sakha/plugin-sdk/account-id";
export type {
  ChannelPlugin,
  SakhaPluginApi,
  PluginRuntime,
} from "sakha/plugin-sdk/channel-plugin-common";
export type { SakhaConfig } from "sakha/plugin-sdk/config-contracts";
export type { SlackAccountConfig } from "sakha/plugin-sdk/config-contracts";
export {
  emptyPluginConfigSchema,
  formatPairingApproveHint,
} from "sakha/plugin-sdk/channel-plugin-common";
export { loadOutboundMediaFromUrl } from "sakha/plugin-sdk/outbound-media";
export { looksLikeSlackTargetId, normalizeSlackMessagingTarget } from "./target-parsing.js";
export { getChatChannelMeta } from "./channel-api.js";
export {
  createActionGate,
  imageResultFromFile,
  jsonResult,
  readNumberParam,
  readPositiveIntegerParam,
  readReactionParams,
  readStringParam,
  withNormalizedTimestamp,
} from "sakha/plugin-sdk/channel-actions";
