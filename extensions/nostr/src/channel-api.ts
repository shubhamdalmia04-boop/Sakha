// Nostr API module exposes the plugin public contract.
export {
  buildChannelConfigSchema,
  DEFAULT_ACCOUNT_ID,
  formatPairingApproveHint,
  type ChannelPlugin,
} from "sakha/plugin-sdk/channel-plugin-common";
export type { ChannelOutboundAdapter } from "sakha/plugin-sdk/channel-contract";
export {
  collectStatusIssuesFromLastError,
  createDefaultChannelRuntimeState,
} from "sakha/plugin-sdk/status-helpers";
