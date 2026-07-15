---
summary: "Uninstall Sakha completely (CLI, service, state, workspace)"
read_when:
  - You want to remove Sakha from a machine
  - The gateway service is still running after uninstall
title: "Uninstall"
---

Two paths:

- **Easy path** if `sakha` is still installed.
- **Manual service removal** if the CLI is gone but the service is still running.

## Easy path (CLI still installed)

Recommended: use the built-in uninstaller:

```bash
sakha uninstall
```

When using the CLI, state removal preserves configured workspace directories unless you also select `--workspace`.

Preview what will be removed (safe):

```bash
sakha uninstall --dry-run --all
```

Non-interactive (automation / npx). Use with caution and only after confirming scopes:

```bash
sakha uninstall --all --yes --non-interactive
npx -y sakha uninstall --all --yes --non-interactive
```

Manual steps (same result):

1. Stop the gateway service:

```bash
sakha gateway stop
```

2. Uninstall the gateway service (launchd/systemd/schtasks):

```bash
sakha gateway uninstall
```

3. Delete state + config:

```bash
rm -rf "${SAKHA_STATE_DIR:-$HOME/.sakha}"
```

If you set `SAKHA_CONFIG_PATH` to a custom location outside the state dir, delete that file too.
If you want to keep a workspace inside the state dir, such as `~/.sakha/workspace`, move it aside before running `rm -rf` or delete state contents selectively.

4. Delete your workspace (optional, removes agent files):

```bash
rm -rf ~/.sakha/workspace
```

5. Remove the CLI install (pick the one you used):

```bash
npm rm -g sakha
pnpm remove -g sakha
bun remove -g sakha
```

6. If you installed the macOS app:

```bash
rm -rf /Applications/Sakha.app
```

Notes:

- If you used profiles (`--profile` / `SAKHA_PROFILE`), repeat step 3 for each state dir (defaults are `~/.sakha-<profile>`).
- In remote mode, the state dir lives on the **gateway host**, so run steps 1-4 there too.

## Manual service removal (CLI not installed)

Use this if the gateway service keeps running but `sakha` is missing.

### macOS (launchd)

Default label is `ai.sakha.gateway` (or `ai.sakha.<profile>`; legacy `com.sakha.*` may still exist):

```bash
launchctl bootout gui/$UID/ai.sakha.gateway
rm -f ~/Library/LaunchAgents/ai.sakha.gateway.plist
```

If you used a profile, replace the label and plist name with `ai.sakha.<profile>`. Remove any legacy `com.sakha.*` plists if present.

### Linux (systemd user unit)

Default unit name is `sakha-gateway.service` (or `sakha-gateway-<profile>.service`):

```bash
systemctl --user disable --now sakha-gateway.service
rm -f ~/.config/systemd/user/sakha-gateway.service
systemctl --user daemon-reload
```

### Windows (Scheduled Task)

Default task name is `Sakha Gateway` (or `Sakha Gateway (<profile>)`).
The task script lives under your state dir as `gateway.cmd`; current installs may
also create a windowless `gateway.vbs` launcher that Task Scheduler runs instead
of opening `gateway.cmd` directly.

```powershell
schtasks /Delete /F /TN "Sakha Gateway"
Remove-Item -Force "$env:USERPROFILE\.sakha\gateway.cmd" -ErrorAction SilentlyContinue
Remove-Item -Force "$env:USERPROFILE\.sakha\gateway.vbs" -ErrorAction SilentlyContinue
```

If you used a profile, delete the matching task name and the `gateway.cmd` /
`gateway.vbs` files under `~\.sakha-<profile>`.

## Normal install vs source checkout

### Normal install (install.sh / npm / pnpm / bun)

If you used `https://sakha.ai/install.sh` or `install.ps1`, the CLI was installed with `npm install -g sakha@latest`.
Remove it with `npm rm -g sakha` (or `pnpm remove -g` / `bun remove -g` if you installed that way).

### Source checkout (git clone)

If you run from a repo checkout (`git clone` + `sakha ...` / `bun run sakha ...`):

1. Uninstall the gateway service **before** deleting the repo (use the easy path above or manual service removal).
2. Delete the repo directory.
3. Remove state + workspace as shown above.

## Related

- [Install overview](/install)
- [Migration guide](/install/migrating)
