// Signal plugin module implements account types behavior.
import type { SakhaConfig } from "sakha/plugin-sdk/config-contracts";

export type SignalAccountConfig = Omit<
  Exclude<NonNullable<SakhaConfig["channels"]>["signal"], undefined>,
  "accounts"
>;
