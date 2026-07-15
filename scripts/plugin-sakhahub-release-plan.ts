#!/usr/bin/env -S node --import tsx
// Plugin Sakhahub Release Plan script supports Sakha repository automation.

import { pathToFileURL } from "node:url";
import {
  collectPluginSakhaHubReleasePlan,
  parsePluginReleaseArgs,
} from "./lib/plugin-sakhahub-release.ts";

export async function collectPluginReleasePlanForSakhaHub(argv: string[]) {
  const { selection, selectionMode, baseRef, headRef } = parsePluginReleaseArgs(argv);
  return await collectPluginSakhaHubReleasePlan({
    selection,
    selectionMode,
    gitRange: baseRef && headRef ? { baseRef, headRef } : undefined,
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const plan = await collectPluginReleasePlanForSakhaHub(process.argv.slice(2));
  console.log(JSON.stringify(plan, null, 2));
}
