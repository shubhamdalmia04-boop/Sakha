---
summary: "Route credential-scoped models through SakhaRouter and show managed quotas"
title: "SakhaRouter"
read_when:
  - You want one managed key for multiple model providers
  - You need SakhaRouter model discovery or quota reporting in Sakha
---

SakhaRouter gives Sakha one policy-scoped key for multiple upstream model
providers. The bundled plugin discovers only the models allowed for that key,
routes each model through its declared protocol, and reports the key's budget
and aggregate usage on Sakha usage surfaces.

You do not install or authenticate each upstream provider plugin on the
Sakha host. Upstream credentials and provider-specific forwarding stay in
SakhaRouter. Sakha needs only the bundled `@sakha/sakharouter` plugin and an
issued SakhaRouter credential.

| Property      | Value                                    |
| ------------- | ---------------------------------------- |
| Provider      | `sakharouter`                            |
| Package       | `@sakha/sakharouter`                     |
| Auth          | `SAKHAROUTER_API_KEY`                    |
| Default URL   | `https://sakharouter.sakha.ai`           |
| Model catalog | Credential-scoped via `/v1/catalog`      |
| Quotas        | Monthly budget and usage via `/v1/usage` |

## Getting started

<Steps>
  <Step title="Get a scoped credential">
    Ask your SakhaRouter administrator for a credential whose policy includes
    the providers, models, and monthly budget you should use. Credentials are
    revealed once when issued.
  </Step>
  <Step title="Configure Sakha">
    ```bash
    export SAKHAROUTER_API_KEY="..."
    sakha onboard --auth-choice sakharouter-api-key
    sakha plugins enable sakharouter
    ```

    The plugin is bundled with Sakha. If your configuration sets
    `plugins.allow`, add `sakharouter` to that list before enabling it. For a
    custom deployment, set `models.providers.sakharouter.baseUrl` to the
    SakhaRouter origin; the default is `https://sakharouter.sakha.ai`.

  </Step>
  <Step title="List granted models">
    ```bash
    sakha models list --all --provider sakharouter
    ```

    Use the returned model refs exactly as shown. They retain the upstream
    namespace, such as `sakharouter/openai/...`, `sakharouter/anthropic/...`, or
    `sakharouter/google/...`. If `agents.defaults.models` is an allowlist in your
    configuration, add each selected SakhaRouter ref to it.

  </Step>
  <Step title="Select a model">
    ```bash
    sakha models set sakharouter/<provider>/<model>
    ```

    You can also select a returned model for one run with
    `sakha agent --model sakharouter/<provider>/<model> --message "..."`.

  </Step>
</Steps>

## Model discovery

`GET /v1/catalog` is the source of truth. Sakha does not ship a second,
fixed list of SakhaRouter models. A model configured in SakhaRouter appears when:

- the credential's policy grants its provider;
- the provider connection is enabled and ready;
- the catalog model advertises a supported LLM capability; and
- the catalog exposes a transport contract supported by the plugin.

Adding another model to a supported SakhaRouter provider therefore does not
require an Sakha release or another provider plugin. The next catalog
refresh discovers it. A model that needs a new wire protocol requires support
in the SakhaRouter plugin before Sakha advertises it.

## Protocol and provider plugins

You do not need to install every upstream company's auth plugin. SakhaRouter
owns upstream credentials; its catalog tells Sakha which transport to use.
The plugin supports:

| Catalog route                  | Sakha transport        |
| ------------------------------ | ---------------------- |
| OpenAI-compatible chat         | `openai-completions`   |
| OpenAI-compatible Responses    | `openai-responses`     |
| Native Anthropic Messages      | `anthropic-messages`   |
| Native Google Gemini streaming | `google-generative-ai` |

The plugin also applies the matching replay and tool-schema policies for those
families. Catalog rows using another request/stream format are intentionally
not advertised as Sakha text models. Normalize those providers to one of the
supported contracts in SakhaRouter rather than sending an incompatible payload.

## Quotas and usage

SakhaRouter's `/v1/usage` response feeds the normal Sakha provider-usage
surfaces. `/status` and related dashboard status show the monthly budget window
when the key has a limit, plus request, token, and spend totals. Unmetered keys
still show aggregate usage without a percentage window.

Quota lookup uses the same scoped key as model discovery. A failed quota lookup
does not block model execution.

Check the live snapshot with:

```bash
sakha status --usage
sakha models status
```

The same provider snapshot is available to `/status` in chat and Sakha's
usage UI. The budget is policy-wide, so requests made by another client using
the same SakhaRouter policy can change the remaining percentage.

## Troubleshooting

| Symptom                                   | Check                                                                                                                                          |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| No SakhaRouter models                     | Confirm the plugin is enabled and allowed by `plugins.allow`, then check that the credential is active and grants at least one ready provider. |
| A configured SakhaRouter model is missing | Inspect its `/v1/catalog` capability and route format. Unsupported transport contracts are intentionally filtered.                             |
| `Unknown model: sakharouter/...`          | Add the exact catalog ref to `agents.defaults.models` when that configuration map is being used as an allowlist.                               |
| `401` or `403` from catalog or usage      | Reissue or re-scope the SakhaRouter credential; Sakha does not fall back to upstream provider keys.                                            |
| Model call fails after discovery          | Check the provider connection and upstream health in SakhaRouter, then retry after its readiness state recovers.                               |
| Usage has totals but no percentage        | The policy is unmetered; add a monthly budget in SakhaRouter to expose a percentage window.                                                    |

## Security behavior

- Catalog discovery is scoped to the configured proxy key and cached per key.
- The proxy key is attached only at request dispatch; it is not stored in model metadata.
- Native Anthropic and Gemini model ids are rewritten to their upstream ids only at dispatch.
- Unsupported or ungranted catalog rows fail closed and are not selectable.

## Related

<CardGroup cols={2}>
  <Card title="Model providers" href="/concepts/model-providers" icon="layers">
    Provider configuration and model selection.
  </Card>
  <Card title="Usage tracking" href="/concepts/usage-tracking" icon="chart-line">
    Sakha usage and status surfaces.
  </Card>
</CardGroup>
