// Mattermost plugin module implements secret input behavior.
export type { SecretInput } from "sakha/plugin-sdk/secret-input";
export {
  buildSecretInputSchema,
  hasConfiguredSecretInput,
  normalizeResolvedSecretInputString,
  normalizeSecretInputString,
} from "sakha/plugin-sdk/secret-input";
