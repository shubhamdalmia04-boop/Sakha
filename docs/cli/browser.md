---
summary: "CLI reference for `sakha browser` (lifecycle, profiles, tabs, actions, state, and debugging)"
read_when:
  - You use `sakha browser` and want examples for common tasks
  - You want to control a browser running on another machine via a node host
  - You want to attach to your local signed-in Chrome via Chrome MCP
title: "Browser"
---

# `sakha browser`

Manage Sakha's browser control surface and run browser actions (lifecycle, profiles, tabs, snapshots, screenshots, navigation, input, state emulation, and debugging).

Related:

- Browser tool + API: [Browser tool](/tools/browser)

## Common flags

- `--url <gatewayWsUrl>`: Gateway WebSocket URL (defaults to config).
- `--token <token>`: Gateway token (if required).
- `--timeout <ms>`: request timeout (ms).
- `--expect-final`: wait for a final Gateway response.
- `--browser-profile <name>`: choose a browser profile (default from config).
- `--json`: machine-readable output (where supported).

## Quick start (local)

```bash
sakha browser profiles
sakha browser --browser-profile sakha start
sakha browser --browser-profile sakha open https://example.com
sakha browser --browser-profile sakha snapshot
```

Agents can run the same readiness check with `browser({ action: "doctor" })`.

## Quick troubleshooting

If `start` fails with `not reachable after start`, troubleshoot CDP readiness first. If `start` and `tabs` succeed but `open` or `navigate` fails, the browser control plane is healthy and the failure is usually navigation SSRF policy.

Minimal sequence:

```bash
sakha browser --browser-profile sakha doctor
sakha browser --browser-profile sakha start
sakha browser --browser-profile sakha tabs
sakha browser --browser-profile sakha open https://example.com
```

Detailed guidance: [Browser troubleshooting](/tools/browser#cdp-startup-failure-vs-navigation-ssrf-block)

## Lifecycle

```bash
sakha browser status
sakha browser doctor
sakha browser doctor --deep
sakha browser start
sakha browser start --headless
sakha browser stop
sakha browser --browser-profile sakha reset-profile
```

Notes:

- `doctor --deep` adds a live snapshot probe. It is useful when basic CDP
  readiness is green but you want proof that the current tab can be inspected.
- For `attachOnly` and remote CDP profiles, `sakha browser stop` closes the
  active control session and clears temporary emulation overrides even when
  Sakha did not launch the browser process itself.
- For local managed profiles, `sakha browser stop` stops the spawned browser
  process.
- `sakha browser start --headless` applies only to that start request and
  only when Sakha launches a local managed browser. It does not rewrite
  `browser.headless` or profile config, and it is a no-op for an already-running
  browser.
- On Linux hosts without `DISPLAY` or `WAYLAND_DISPLAY`, local managed profiles
  run headless automatically unless `SAKHA_BROWSER_HEADLESS=0`,
  `browser.headless=false`, or `browser.profiles.<name>.headless=false`
  explicitly requests a visible browser.

## If the command is missing

If `sakha browser` is an unknown command, check `plugins.allow` in
`~/.sakha/sakha.json`.

When `plugins.allow` is present, list the bundled browser plugin explicitly
unless the config already has a root `browser` block:

```json5
{
  plugins: {
    allow: ["telegram", "browser"],
  },
}
```

An explicit root `browser` block, for example `browser.enabled=true` or
`browser.profiles.<name>`, also activates the bundled browser plugin under a
restrictive plugin allowlist.

Related: [Browser tool](/tools/browser#missing-browser-command-or-tool)

## Profiles

Profiles are named browser routing configs. In practice:

- `sakha`: launches or attaches to a dedicated Sakha-managed Chrome instance (isolated user data dir).
- `user`: controls your existing signed-in Chrome session via Chrome DevTools MCP.
- custom CDP profiles: point at a local or remote CDP endpoint.

```bash
sakha browser profiles
sakha browser create-profile --name work --color "#FF5A36"
sakha browser create-profile --name chrome-live --driver existing-session
sakha browser create-profile --name remote --cdp-url https://browser-host.example.com
sakha browser delete-profile --name work
```

Use a specific profile:

```bash
sakha browser --browser-profile work tabs
```

## Tabs

```bash
sakha browser tabs
sakha browser tab new --label docs
sakha browser tab label t1 docs
sakha browser tab select 2
sakha browser tab close 2
sakha browser open https://docs.sakha.ai --label docs
sakha browser focus docs
sakha browser close t1
```

`tabs` returns `suggestedTargetId` first, then the stable `tabId` such as `t1`,
the optional label, and the raw `targetId`. Agents should pass
`suggestedTargetId` back into `focus`, `close`, snapshots, and actions. You can
assign a label with `open --label`, `tab new --label`, or `tab label`; labels,
tab ids, raw target ids, and unique target-id prefixes are all accepted.
The request field is still named `targetId` for compatibility, but it accepts
these tab references. Treat raw target ids as diagnostic handles, not durable
agent memory.
When Chromium replaces the underlying raw target during a navigation or form
submit, Sakha keeps the stable `tabId`/label attached to the replacement tab
when it can prove the match. Raw target ids remain volatile; prefer
`suggestedTargetId`.

## Snapshot / screenshot / actions

Snapshot:

```bash
sakha browser snapshot
sakha browser snapshot --urls
```

Screenshot:

```bash
sakha browser screenshot
sakha browser screenshot --full-page
sakha browser screenshot --ref e12
sakha browser screenshot --labels
```

Notes:

- `--full-page` is for page captures only; it cannot be combined with `--ref`
  or `--element`.
- `existing-session` / `user` profiles support page screenshots and `--ref`
  screenshots from snapshot output, but not CSS `--element` screenshots.
- `--labels` overlays current snapshot refs on the screenshot. On
  Playwright-backed profiles, it works with `--full-page` (full-page label
  overlay), `--ref` (element-clip label overlay by ARIA ref), and `--element`
  (element-clip label overlay by CSS selector); in element-clip modes, labels
  are projected relative to the element. The response also includes an
  `annotations` array with each ref's bounding box. Each item has `ref`,
  `number`, `role`, optional `name`, and `box: {x, y, width, height}`;
  coordinates are in the captured image's space (viewport / fullpage /
  element-relative). The field is omitted when empty.
  `existing-session` profiles render a chrome-mcp overlay on page screenshots
  but do not use the Playwright projection helper and do not include
  `annotations`; CSS `--element` screenshots are unsupported there. Without
  Playwright or chrome-mcp, labeled screenshots are not available. Prior
  releases ignored `--full-page`, `--ref`, and `--element` on labeled
  Playwright screenshots and always returned a viewport capture; labeled
  screenshots now honor those scopes.
- `snapshot --urls` appends discovered link destinations to AI snapshots so
  agents can choose direct navigation targets instead of guessing from link
  text alone.

Navigate/click/type (ref-based UI automation):

```bash
sakha browser navigate https://example.com
sakha browser click <ref>
sakha browser click-coords 120 340
sakha browser type <ref> "hello"
sakha browser press Enter
sakha browser hover <ref>
sakha browser scrollintoview <ref>
sakha browser drag <startRef> <endRef>
sakha browser select <ref> OptionA OptionB
sakha browser fill --fields '[{"ref":"1","value":"Ada"}]'
sakha browser wait --text "Done"
sakha browser evaluate --fn '(el) => el.textContent' --ref <ref>
sakha browser evaluate --fn 'const title = document.title; return title;'
sakha browser evaluate --timeout-ms 30000 --fn 'async () => { await window.ready; return true; }'
```

`evaluate --fn` accepts a function source, an expression, or a statement body.
Statement bodies are wrapped as async functions, so use `return` for the value
you want back. Use `evaluate --timeout-ms <ms>` when the page-side function may
need longer than the default evaluate timeout.

Action responses return the current raw `targetId` after action-triggered page
replacement when Sakha can prove the replacement tab. Scripts should still
store and pass `suggestedTargetId`/labels for long-lived workflows.

File + dialog helpers:

```bash
sakha browser upload /tmp/sakha/uploads/file.pdf --ref <ref>
sakha browser upload media://inbound/file.pdf --ref <ref>
sakha browser waitfordownload
sakha browser download <ref> report.pdf
sakha browser dialog --accept
sakha browser dialog --dismiss --dialog-id d1
```

Managed Chrome profiles save ordinary click-triggered downloads into the Sakha
downloads directory (`/tmp/sakha/downloads` by default, or the configured temp
root). Use `waitfordownload` or `download` when the agent needs to wait for a
specific file and return its path; those explicit waiters own the next download.
Uploads accept files from the Sakha temp uploads root and Sakha-managed
inbound media, including `media://inbound/<id>` and sandbox-relative
`media/inbound/<id>` references. Nested media refs, traversal, and arbitrary
local paths remain rejected.
When an action opens a modal dialog, the action response returns
`blockedByDialog` with `browserState.dialogs.pending`; pass `--dialog-id` to
answer it directly. Dialogs handled outside Sakha appear under
`browserState.dialogs.recent`.

## State and storage

Viewport + emulation:

```bash
sakha browser resize 1280 720
sakha browser set viewport 1280 720
sakha browser set offline on
sakha browser set media dark
sakha browser set timezone Europe/London
sakha browser set locale en-GB
sakha browser set geo 51.5074 -0.1278 --accuracy 25
sakha browser set device "iPhone 14"
sakha browser set headers '{"x-test":"1"}'
sakha browser set credentials myuser mypass
```

Cookies + storage:

```bash
sakha browser cookies
sakha browser cookies set session abc123 --url https://example.com
sakha browser cookies clear
sakha browser storage local get
sakha browser storage local set token abc123
sakha browser storage session clear
```

## Debugging

```bash
sakha browser console --level error
sakha browser pdf
sakha browser responsebody "**/api"
sakha browser highlight <ref>
sakha browser errors --clear
sakha browser requests --filter api
sakha browser trace start
sakha browser trace stop --out trace.zip
```

## Existing Chrome via MCP

Use the built-in `user` profile, or create your own `existing-session` profile:

```bash
sakha browser --browser-profile user tabs
sakha browser create-profile --name chrome-live --driver existing-session
sakha browser create-profile --name brave-live --driver existing-session --user-data-dir "~/Library/Application Support/BraveSoftware/Brave-Browser"
sakha browser create-profile --name chrome-port --driver existing-session --cdp-url http://127.0.0.1:9222
sakha browser --browser-profile chrome-live tabs
```

The default existing-session path is host-only Chrome MCP auto-connect. If the browser is already
running with a DevTools endpoint, pass `--cdp-url` so Chrome MCP attaches to that endpoint instead.
For Docker, Browserless, or other remote setups where Chrome MCP semantics are not needed, use a
CDP profile.

Current existing-session limits:

- snapshot-driven actions use refs, not CSS selectors
- `browser.actionTimeoutMs` defaults supported `act` requests to 60000 ms when
  callers omit `timeoutMs`; per-call `timeoutMs` still wins.
- `click` is left-click only
- `type` does not support `slowly=true`
- `press` does not support `delayMs`
- `hover`, `scrollintoview`, `drag`, `select`, `fill`, and `evaluate` reject
  per-call timeout overrides
- `select` supports one value only
- `wait --load networkidle` is not supported on existing-session profiles (works on managed and raw/remote CDP)
- file uploads require `--ref` / `--input-ref`, do not support CSS
  `--element`, and currently support one file at a time
- dialog hooks do not support `--timeout`
- screenshots support page captures and `--ref`, but not CSS `--element`
- `responsebody`, download interception, PDF export, and batch actions still
  require a managed browser or raw CDP profile

## Remote browser control (node host proxy)

If the Gateway runs on a different machine than the browser, run a **node host** on the machine that has Chrome/Brave/Edge/Chromium. The Gateway will proxy browser actions to that node (no separate browser control server required).

Use `gateway.nodes.browser.mode` to control auto-routing and `gateway.nodes.browser.node` to pin a specific node if multiple are connected.

Security + remote setup: [Browser tool](/tools/browser), [Remote access](/gateway/remote), [Tailscale](/gateway/tailscale), [Security](/gateway/security)

## Related

- [CLI reference](/cli)
- [Browser](/tools/browser)
