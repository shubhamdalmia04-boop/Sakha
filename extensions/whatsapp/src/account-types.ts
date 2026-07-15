// Whatsapp plugin module implements account types behavior.
import type { SakhaConfig } from "sakha/plugin-sdk/config-contracts";

export type WhatsAppAccountConfig = NonNullable<
  NonNullable<NonNullable<SakhaConfig["channels"]>["whatsapp"]>["accounts"]
>[string];
