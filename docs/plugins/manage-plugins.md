---
summary: "Quick examples for listing, installing, updating, inspecting, and uninstalling Sakha plugins"
read_when:
  - You want quick plugin list, install, update, inspect, or uninstall examples
  - You want to choose a plugin install source
  - You want the right reference for publishing plugin packages
title: "Manage plugins"
sidebarTitle: "Manage plugins"
doc-schema-version: 1
---

Use this page for common plugin management commands. For the exhaustive command
contract, flags, source-selection rules, and edge cases, see
[`sakha plugins`](/cli/plugins).

Most install workflows are:

1. find a package
2. install it from SakhaHub, npm, git, or a local path
3. let the managed Gateway auto-restart, or restart it manually when unmanaged
4. verify the plugin's runtime registrations

## List and search plugins

```bash
sakha plugins list
sakha plugins list --enabled
sakha plugins list --verbose
sakha plugins list --json
sakha plugins search "calendar"
```

Use `--json` for scripts:

```bash
sakha plugins list --json \
  | jq '.plugins[] | {id, enabled, format, source, dependencyStatus}'
```

`plugins list` is a cold inventory check. It shows what Sakha can discover
from config, manifests, and the plugin registry; it does not prove that an
already-running Gateway imported the plugin runtime. The JSON output includes
registry diagnostics and each plugin's static `dependencyStatus` when the
plugin package declares `dependencies` or `optionalDependencies`.

`plugins search` queries SakhaHub for installable plugin packages and prints
install hints such as `sakha plugins install sakhahub:<package>`.

## Install plugins

```bash
# Search SakhaHub for plugin packages.
sakha plugins search "calendar"

# Install from SakhaHub.
sakha plugins install sakhahub:<package>
sakha plugins install sakhahub:<package>@1.2.3
sakha plugins install sakhahub:<package>@beta

# Install from npm.
sakha plugins install npm:<package>
sakha plugins install npm:@scope/sakha-plugin@1.2.3
sakha plugins install npm:@sakha/codex

# Install from a local npm pack artifact.
sakha plugins install npm-pack:<path.tgz>

# Install from git or a local development checkout.
sakha plugins install git:github.com/acme/sakha-plugin@v1.0.0
sakha plugins install ./my-plugin
sakha plugins install --link ./my-plugin
```

Bare package specs install from npm during the launch cutover. Use `sakhahub:`,
`npm:`, `git:`, or `npm-pack:` when you need deterministic source selection.
If the bare name matches an official plugin id, Sakha can install the
catalog entry directly.

Use `--force` only when you intentionally want to overwrite an existing install
target. For routine upgrades of tracked npm, SakhaHub, or hook-pack installs, use
`sakha plugins update`.

## Restart and inspect

After installing, updating, or uninstalling plugin code, a running managed
Gateway with config reload enabled restarts automatically. If the Gateway is not
managed or reload is disabled, restart it yourself before checking live runtime
surfaces:

```bash
sakha gateway restart
sakha plugins inspect <plugin-id> --runtime --json
```

Use `inspect --runtime` when you need proof that the plugin registered runtime
surfaces such as tools, hooks, services, Gateway methods, HTTP routes, or
plugin-owned CLI commands. Plain `inspect` and `list` are cold manifest,
config, and registry checks.

## Update plugins

```bash
sakha plugins update <plugin-id>
sakha plugins update <npm-package-or-spec>
sakha plugins update --all
sakha plugins update <plugin-id> --dry-run
```

When you pass a plugin id, Sakha reuses the tracked install spec. Stored
dist-tags such as `@beta` and exact pinned versions continue to be used on
later `update <plugin-id>` runs.

`sakha plugins update --all` is the bulk maintenance path. It still respects
ordinary tracked install specs, but trusted official Sakha plugin records can
sync to the current official catalog target instead of staying on a stale exact
official package. If `update.channel` is set to `beta`, that bulk official sync
uses the beta-channel context. Use a targeted `update <plugin-id>` when you
intentionally want to keep an exact or tagged official spec untouched.

For npm installs, you can pass an explicit package spec to switch the tracked
record:

```bash
sakha plugins update @scope/sakha-plugin@beta
sakha plugins update @scope/sakha-plugin
```

The second command moves a plugin back to the registry's default release line
when it was previously pinned to an exact version or tag.

When `sakha update` runs on the beta channel, plugin records can prefer
matching `@beta` releases. For the exact fallback and pinning rules, see
[`sakha plugins`](/cli/plugins#update).

## Uninstall plugins

```bash
sakha plugins uninstall <plugin-id> --dry-run
sakha plugins uninstall <plugin-id>
sakha plugins uninstall <plugin-id> --keep-files
```

Uninstall removes the plugin's config entry, persisted plugin index record,
allow/deny list entries, and linked load paths when applicable. Managed install
directories are removed unless you pass `--keep-files`. A running managed
Gateway restarts automatically when the uninstall changes plugin source.

In Nix mode (`SAKHA_NIX_MODE=1`), plugin install, update, uninstall, enable,
and disable commands are disabled. Manage those choices in the Nix source for
the install instead.

## Choose a source

| Source      | Use when                                                                    | Example                                                     |
| ----------- | --------------------------------------------------------------------------- | ----------------------------------------------------------- |
| SakhaHub    | You want Sakha-native discovery, scan summaries, versions, and hints        | `sakha plugins install sakhahub:<package>`                  |
| npmjs.com   | You already ship JavaScript packages or need npm dist-tags/private registry | `sakha plugins install npm:@acme/sakha-plugin`              |
| git         | You want a branch, tag, or commit from a repository                         | `sakha plugins install git:github.com/<owner>/<repo>@<ref>` |
| local path  | You are developing or testing a plugin on the same machine                  | `sakha plugins install --link ./my-plugin`                  |
| npm pack    | You are proving a local package artifact through npm install semantics      | `sakha plugins install npm-pack:<path.tgz>`                 |
| marketplace | You are installing a Claude-compatible marketplace plugin                   | `sakha plugins install <plugin> --marketplace <source>`     |

Managed local path installs must be plugin directories or archives. Put
standalone plugin files in `plugins.load.paths` instead of installing them with
`plugins install`.

## Publish plugins

SakhaHub is the primary public discovery surface for Sakha plugins. Publish
there when you want users to find plugin metadata, version history, registry
scan results, and install hints before they install.

```bash
npm i -g sakhahub
sakhahub login
sakhahub package publish your-org/your-plugin --dry-run
sakhahub package publish your-org/your-plugin
sakhahub package publish your-org/your-plugin@v1.0.0
```

Native npm plugins must include a plugin manifest and package metadata before
publishing:

```json package.json
{
  "name": "@acme/sakha-plugin",
  "version": "1.0.0",
  "type": "module",
  "sakha": {
    "extensions": ["./dist/index.js"]
  }
}
```

```bash
npm publish --access public
sakha plugins install npm:@acme/sakha-plugin
sakha plugins install npm:@acme/sakha-plugin@beta
sakha plugins install npm:@acme/sakha-plugin@1.0.0
```

Use these pages for the full publishing contract instead of treating this page
as the publishing reference:

- [SakhaHub publishing](/sakhahub/publishing) explains owners, scopes, releases,
  review, package validation, and package transfer.
- [Building plugins](/plugins/building-plugins) shows the plugin package shape
  and first publish workflow.
- [Plugin manifest](/plugins/manifest) defines native plugin manifest fields.

If the same package is available on both SakhaHub and npm, use the explicit
`sakhahub:` or `npm:` prefix when you need to force one source.

## Related

- [Plugins](/tools/plugin) - install, configure, restart, and troubleshoot
- [`sakha plugins`](/cli/plugins) - full CLI reference
- [Community plugins](/plugins/community) - public discovery and SakhaHub publishing
- [SakhaHub](/sakhahub/cli) - registry CLI operations
- [Building plugins](/plugins/building-plugins) - create a plugin package
- [Plugin manifest](/plugins/manifest) - manifest and package metadata
