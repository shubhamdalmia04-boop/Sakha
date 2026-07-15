/**
 * Trash helpers for Browser-owned files constrained to user and Sakha temp
 * roots.
 */
import os from "node:os";
import { movePathToTrash as movePathToTrashWithAllowedRoots } from "sakha/plugin-sdk/browser-config";
import { resolvePreferredSakhaTmpDir } from "sakha/plugin-sdk/temp-path";

/** Moves a path to trash only when it lives under allowed Browser roots. */
export async function movePathToTrash(targetPath: string): Promise<string> {
  return await movePathToTrashWithAllowedRoots(targetPath, {
    allowedRoots: [os.homedir(), resolvePreferredSakhaTmpDir()],
  });
}
