// Private runtime barrel for the bundled Twitch extension.
// Keep this barrel thin and aligned with the local extension surface.

export type {
  ChannelAccountSnapshot,
  ChannelCapabilities,
  ChannelGatewayContext,
  ChannelLogSink,
  ChannelMessageActionAdapter,
  ChannelMessageActionContext,
  ChannelMeta,
  ChannelOutboundAdapter,
  ChannelOutboundContext,
  ChannelResolveKind,
  ChannelResolveResult,
  ChannelStatusAdapter,
} from "sakha/plugin-sdk/channel-contract";
export type { ChannelPlugin } from "sakha/plugin-sdk/channel-core";
export type { OutboundDeliveryResult } from "sakha/plugin-sdk/channel-send-result";
export type { SakhaConfig } from "sakha/plugin-sdk/config-contracts";
export type { RuntimeEnv } from "sakha/plugin-sdk/runtime";
export type { WizardPrompter } from "sakha/plugin-sdk/setup";
