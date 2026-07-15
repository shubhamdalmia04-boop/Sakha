/**
 * Browser test-support re-exports from shared plugin-sdk test fixtures.
 */
export {
  createCliRuntimeCapture,
  expectGeneratedTokenPersistedToGatewayAuth,
  type CliMockOutputRuntime,
  type CliRuntimeCapture,
} from "sakha/plugin-sdk/test-fixtures";
export {
  createTempHomeEnv,
  withEnv,
  withEnvAsync,
  withFetchPreconnect,
  isLiveTestEnabled,
} from "sakha/plugin-sdk/test-env";
export type { FetchMock, TempHomeEnv } from "sakha/plugin-sdk/test-env";
export type { SakhaConfig } from "sakha/plugin-sdk/config-contracts";
