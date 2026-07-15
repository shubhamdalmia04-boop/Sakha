// Imessage plugin module implements account types behavior.
import type { SakhaConfig } from "sakha/plugin-sdk/config-contracts";

export type IMessageAccountConfig = Omit<
  NonNullable<NonNullable<SakhaConfig["channels"]>["imessage"]>,
  "accounts" | "defaultAccount"
>;
