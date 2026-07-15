#!/usr/bin/env -S node --import tsx
// Sakha release SakhaHub plan CLI emits release workflow routing as JSON.

import { pathToFileURL } from "node:url";
import {
  buildSakhaReleaseSakhaHubPlan,
  parseSakhaReleaseSakhaHubPlanArgs,
} from "./lib/sakha-release-sakhahub-plan.ts";

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const args = parseSakhaReleaseSakhaHubPlanArgs(process.argv.slice(2));
  const plan = await buildSakhaReleaseSakhaHubPlan(args);
  console.log(JSON.stringify(plan, null, 2));
}
