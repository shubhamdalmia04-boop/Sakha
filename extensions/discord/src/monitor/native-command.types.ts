// Discord type declarations define plugin contracts.
import type { SakhaConfig } from "sakha/plugin-sdk/config-contracts";
import type { CommandArgValues } from "sakha/plugin-sdk/native-command-registry";

export type DiscordConfig = NonNullable<SakhaConfig["channels"]>["discord"];

export type DiscordCommandArgs = {
  raw?: string;
  values?: CommandArgValues;
};
