/** Process env key that marks child commands as launched by the Sakha CLI. */
export const SAKHA_CLI_ENV_VAR = "SAKHA_CLI";

/** Stable marker value used for Sakha-launched subprocess detection. */
export const SAKHA_CLI_ENV_VALUE = "1";

/** Returns a cloned env object with the Sakha CLI marker set. */
export function markSakhaExecEnv<T extends Record<string, string | undefined>>(
  /** Source environment to clone before adding the subprocess marker. */
  env: T,
): T {
  return {
    ...env,
    [SAKHA_CLI_ENV_VAR]: SAKHA_CLI_ENV_VALUE,
  };
}

/** Mutates an existing process env object so current-process children inherit the marker. */
export function ensureSakhaExecMarkerOnProcess(
  /** Process env object to mutate; defaults to the current process environment. */
  env: NodeJS.ProcessEnv = process.env,
): NodeJS.ProcessEnv {
  env[SAKHA_CLI_ENV_VAR] = SAKHA_CLI_ENV_VALUE;
  return env;
}
