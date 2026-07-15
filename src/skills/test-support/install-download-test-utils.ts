// Install download test utilities provide isolated state and workspace paths.
import { createSakhaTestState, type SakhaTestState } from "../../test-utils/sakha-test-state.js";

/** Creates isolated Sakha state for install download tests. */
export async function createInstallDownloadTestState(): Promise<SakhaTestState> {
  return await createSakhaTestState({
    layout: "state-only",
    prefix: "sakha-skills-install-",
  });
}
