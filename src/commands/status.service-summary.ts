// Reads service manager state for status reports.
// Converts gateway/node launchd/systemd state into a compact summary shape.

import { SAKHA_WRAPPER_ENV_KEY } from "../daemon/program-args.js";
import {
  summarizeGatewayServiceLayout,
  type GatewayServiceLayoutSummary,
} from "../daemon/service-layout.js";
import type { GatewayServiceRuntime } from "../daemon/service-runtime.js";
import type { GatewayServiceCommandConfig } from "../daemon/service-types.js";
import { readGatewayServiceState, type GatewayService } from "../daemon/service.js";

type ServiceStatusSummary = {
  label: string;
  installed: boolean | null;
  loaded: boolean;
  managedBySakha: boolean;
  externallyManaged: boolean;
  loadedText: string;
  runtime: GatewayServiceRuntime | undefined;
  layout?: GatewayServiceLayoutSummary;
  wrapperPath?: string;
};

function normalizeServiceWrapperPath(
  command: GatewayServiceCommandConfig | null,
): string | undefined {
  const wrapperPath = command?.environment?.[SAKHA_WRAPPER_ENV_KEY]?.trim();
  return wrapperPath || undefined;
}

/** Reads a daemon service summary, falling back to unknown when service inspection fails. */
export async function readServiceStatusSummary(
  service: GatewayService,
  fallbackLabel: string,
  timeoutMs?: number,
): Promise<ServiceStatusSummary> {
  try {
    const state = await readGatewayServiceState(service, { env: process.env, timeoutMs });
    const layout = await summarizeGatewayServiceLayout(state.command);
    const wrapperPath = normalizeServiceWrapperPath(state.command);
    const managedBySakha = state.installed;
    // A running unmanaged process still counts as installed for status display.
    const externallyManaged = !managedBySakha && state.running;
    const installed = managedBySakha || externallyManaged;
    const loadedText = externallyManaged
      ? "running (externally managed)"
      : state.loaded
        ? service.loadedText
        : service.notLoadedText;
    return {
      label: service.label,
      installed,
      loaded: state.loaded,
      managedBySakha,
      externallyManaged,
      loadedText,
      runtime: state.runtime,
      ...(layout ? { layout } : {}),
      ...(wrapperPath ? { wrapperPath } : {}),
    };
  } catch {
    // Status output should survive service-manager errors and show an unknown row.
    return {
      label: fallbackLabel,
      installed: null,
      loaded: false,
      managedBySakha: false,
      externallyManaged: false,
      loadedText: "unknown",
      runtime: undefined,
    };
  }
}
