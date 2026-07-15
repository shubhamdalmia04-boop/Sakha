import type { StreamFn } from "sakha/plugin-sdk/agent-core";
import type { ProviderWrapStreamFnContext } from "sakha/plugin-sdk/plugin-entry";
import { prepareSakhaRouterRequestModel } from "./provider-catalog.js";

const ENV_API_KEY_MARKER = "SAKHAROUTER_API_KEY";

function withBearerAuthorization(
  headers: Record<string, string> | undefined,
  apiKey: string,
): Record<string, string> {
  const next: Record<string, string> = {};
  for (const [name, value] of Object.entries(headers ?? {})) {
    if (name.toLowerCase() !== "authorization") {
      next[name] = value;
    }
  }
  next.Authorization = `Bearer ${apiKey}`;
  return next;
}

function createSakhaRouterStreamWrapper(underlying: StreamFn | undefined): StreamFn | undefined {
  if (!underlying) {
    return undefined;
  }
  return (model, context, options) => {
    const apiKey = options?.apiKey?.trim();
    const preparedModel = prepareSakhaRouterRequestModel(model);
    if (!apiKey || apiKey === ENV_API_KEY_MARKER) {
      return underlying(preparedModel, context, options);
    }
    return underlying(
      {
        ...preparedModel,
        headers: withBearerAuthorization(preparedModel.headers, apiKey),
      },
      context,
      options,
    );
  };
}

export function wrapSakhaRouterProviderStream(
  ctx: ProviderWrapStreamFnContext,
): StreamFn | undefined {
  return createSakhaRouterStreamWrapper(ctx.streamFn);
}
