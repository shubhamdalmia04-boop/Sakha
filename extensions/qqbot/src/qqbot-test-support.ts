// Qqbot plugin module implements qqbot test support behavior.
import type { SakhaConfig } from "sakha/plugin-sdk/config-contracts";

export function makeQqbotSecretRefConfig(): SakhaConfig {
  return {
    channels: {
      qqbot: {
        appId: "123456",
        clientSecret: {
          source: "env",
          provider: "default",
          id: "QQBOT_CLIENT_SECRET",
        },
      },
    },
  } as SakhaConfig;
}

export function makeQqbotDefaultAccountConfig(): SakhaConfig {
  return {
    channels: {
      qqbot: {
        defaultAccount: "bot2",
        accounts: {
          bot2: { appId: "123456" },
        },
      },
    },
  } as SakhaConfig;
}
