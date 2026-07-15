// Whatsapp plugin module implements doctor contract behavior.
import type { ChannelDoctorConfigMutation } from "sakha/plugin-sdk/channel-contract";
import type { SakhaConfig } from "sakha/plugin-sdk/config-contracts";
import { normalizeCompatibilityConfig as normalizeCompatibilityConfigImpl } from "./doctor.js";

export function normalizeCompatibilityConfig({
  cfg,
}: {
  cfg: SakhaConfig;
}): ChannelDoctorConfigMutation {
  return normalizeCompatibilityConfigImpl({ cfg });
}
