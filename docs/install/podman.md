---
summary: "Run Sakha in a rootless Podman container"
read_when:
  - You want a containerized gateway with Podman instead of Docker
title: "Podman"
---

Run the Sakha Gateway in a rootless Podman container, managed by your current non-root user.

The intended model is:

- Podman runs the gateway container.
- Your host `sakha` CLI is the control plane.
- Persistent state lives on the host under `~/.sakha` by default.
- Day-to-day management uses `sakha --container <name> ...` instead of `sudo -u sakha`, `podman exec`, or a separate service user.

## Prerequisites

- **Podman** in rootless mode
- **Sakha CLI** installed on the host
- **Optional:** `systemd --user` if you want Quadlet-managed auto-start
- **Optional:** `sudo` only if you want `loginctl enable-linger "$(whoami)"` for boot persistence on a headless host

## Quick start

<Steps>
  <Step title="One-time setup">
    From the repo root, run `./scripts/podman/setup.sh`.
  </Step>

  <Step title="Start the Gateway container">
    Start the container with `./scripts/run-sakha-podman.sh launch`.
  </Step>

  <Step title="Run onboarding inside the container">
    Run `./scripts/run-sakha-podman.sh launch setup`, then open `http://127.0.0.1:18789/`.
  </Step>

  <Step title="Manage the running container from the host CLI">
    Set `SAKHA_CONTAINER=sakha`, then use normal `sakha` commands from the host.
  </Step>
</Steps>

Setup details:

- `./scripts/podman/setup.sh` builds `sakha:local` in your rootless Podman store by default, or uses `SAKHA_IMAGE` / `SAKHA_PODMAN_IMAGE` if you set one.
- It creates `~/.sakha/sakha.json` with `gateway.mode: "local"` if missing.
- It creates `~/.sakha/.env` with `SAKHA_GATEWAY_TOKEN` if missing.
- For manual launches, the helper reads only a small allowlist of Podman-related keys from `~/.sakha/.env` and passes explicit runtime env vars to the container; it does not hand the full env file to Podman.

Quadlet-managed setup:

```bash
./scripts/podman/setup.sh --quadlet
```

Quadlet is a Linux-only option because it depends on systemd user services.

You can also set `SAKHA_PODMAN_QUADLET=1`.

Optional build/setup env vars:

- `SAKHA_IMAGE` or `SAKHA_PODMAN_IMAGE` -- use an existing/pulled image instead of building `sakha:local`
- `SAKHA_IMAGE_APT_PACKAGES` -- install extra apt packages during image build (also accepts legacy `SAKHA_DOCKER_APT_PACKAGES`)
- `SAKHA_IMAGE_PIP_PACKAGES` -- install extra Python packages during image build; pin versions and use only package indexes you trust
- `SAKHA_EXTENSIONS` -- pre-install plugin dependencies at build time
- `SAKHA_INSTALL_BROWSER` -- pre-install Chromium and Xvfb for browser automation (set to `1` to enable)

Container start:

```bash
./scripts/run-sakha-podman.sh launch
```

The script starts the container as your current uid/gid with `--userns=keep-id` and bind-mounts your Sakha state into the container.

Onboarding:

```bash
./scripts/run-sakha-podman.sh launch setup
```

Then open `http://127.0.0.1:18789/` and use the token from `~/.sakha/.env`.

Model auth in Podman:

- Use Sakha-managed auth during setup: Anthropic API keys for Anthropic, or OpenAI Codex browser OAuth/device-code auth for Codex-backed OpenAI.
- The Podman launcher does not mount host CLI credential homes such as `~/.claude` or `~/.codex` into the setup or gateway container.
- Existing host CLI logins are same-host convenience paths. For container installs, keep provider auth in the mounted `~/.sakha` state that setup manages.

Host CLI default:

```bash
export SAKHA_CONTAINER=sakha
```

Then commands such as these will run inside that container automatically:

```bash
sakha dashboard --no-open
sakha gateway status --deep   # includes extra service scan
sakha doctor
sakha channels login
```

On macOS, Podman machine may make the browser appear non-local to the gateway.
If the Control UI reports device-auth errors after launch, use the Tailscale guidance in
[Podman and Tailscale](#podman--tailscale).

<a id="podman--tailscale"></a>

## Podman and Tailscale

For HTTPS or remote browser access, follow the main Tailscale docs.

Podman-specific note:

- Keep the Podman publish host at `127.0.0.1`.
- Prefer host-managed `tailscale serve` over `sakha gateway --tailscale serve`.
- On macOS, if local browser device-auth context is unreliable, use Tailscale access instead of ad hoc local tunnel workarounds.

See:

- [Tailscale](/gateway/tailscale)
- [Control UI](/web/control-ui)

## Systemd (Quadlet, optional)

If you ran `./scripts/podman/setup.sh --quadlet`, setup installs a Quadlet file at:

```bash
~/.config/containers/systemd/sakha.container
```

Useful commands:

- **Start:** `systemctl --user start sakha.service`
- **Stop:** `systemctl --user stop sakha.service`
- **Status:** `systemctl --user status sakha.service`
- **Logs:** `journalctl --user -u sakha.service -f`

After editing the Quadlet file:

```bash
systemctl --user daemon-reload
systemctl --user restart sakha.service
```

For boot persistence on SSH/headless hosts, enable lingering for your current user:

```bash
sudo loginctl enable-linger "$(whoami)"
```

## Config, env, and storage

- **Config dir:** `~/.sakha`
- **Workspace dir:** `~/.sakha/workspace`
- **Token file:** `~/.sakha/.env`
- **Launch helper:** `./scripts/run-sakha-podman.sh`

The launch script and Quadlet bind-mount host state into the container:

- `SAKHA_CONFIG_DIR` -> `/home/node/.sakha`
- `SAKHA_WORKSPACE_DIR` -> `/home/node/.sakha/workspace`

By default those are host directories, not anonymous container state, so
`sakha.json`, per-agent `auth-profiles.json`, channel/provider state,
sessions, and workspace survive container replacement.
The Podman setup also seeds `gateway.controlUi.allowedOrigins` for `127.0.0.1` and `localhost` on the published gateway port so the local dashboard works with the container's non-loopback bind.

Useful env vars for the manual launcher:

- `SAKHA_PODMAN_CONTAINER` -- container name (`sakha` by default)
- `SAKHA_PODMAN_IMAGE` / `SAKHA_IMAGE` -- image to run
- `SAKHA_PODMAN_GATEWAY_HOST_PORT` -- host port mapped to container `18789`
- `SAKHA_PODMAN_BRIDGE_HOST_PORT` -- host port mapped to container `18790`
- `SAKHA_PODMAN_PUBLISH_HOST` -- host interface for published ports; default is `127.0.0.1`
- `SAKHA_GATEWAY_BIND` -- gateway bind mode inside the container; default is `lan`
- `SAKHA_PODMAN_USERNS` -- `keep-id` (default), `auto`, or `host`

The manual launcher reads `~/.sakha/.env` before finalizing container/image defaults, so you can persist these there.

If you use a non-default `SAKHA_CONFIG_DIR` or `SAKHA_WORKSPACE_DIR`, set the same variables for both `./scripts/podman/setup.sh` and later `./scripts/run-sakha-podman.sh launch` commands. The repo-local launcher does not persist custom path overrides across shells.

Quadlet note:

- The generated Quadlet service intentionally keeps a fixed, hardened default shape: `127.0.0.1` published ports, `--bind lan` inside the container, and `keep-id` user namespace.
- It pins `SAKHA_NO_RESPAWN=1`, `Restart=on-failure`, and `TimeoutStartSec=300`.
- It publishes both `127.0.0.1:18789:18789` (gateway) and `127.0.0.1:18790:18790` (bridge).
- It reads `~/.sakha/.env` as a runtime `EnvironmentFile` for values such as `SAKHA_GATEWAY_TOKEN`, but it does not consume the manual launcher's Podman-specific override allowlist.
- If you need custom publish ports, publish host, or other container-run flags, use the manual launcher or edit `~/.config/containers/systemd/sakha.container` directly, then reload and restart the service.

## Useful commands

- **Container logs:** `podman logs -f sakha`
- **Stop container:** `podman stop sakha`
- **Remove container:** `podman rm -f sakha`
- **Open dashboard URL from host CLI:** `sakha dashboard --no-open`
- **Health/status via host CLI:** `sakha gateway status --deep` (RPC probe + extra
  service scan)

## Troubleshooting

- **Permission denied (EACCES) on config or workspace:** The container runs with `--userns=keep-id` and `--user <your uid>:<your gid>` by default. Ensure the host config/workspace paths are owned by your current user.
- **Gateway start blocked (missing `gateway.mode=local`):** Ensure `~/.sakha/sakha.json` exists and sets `gateway.mode="local"`. `scripts/podman/setup.sh` creates this if missing.
- **Container CLI commands hit the wrong target:** Use `sakha --container <name> ...` explicitly, or export `SAKHA_CONTAINER=<name>` in your shell.
- **`sakha update` fails with `--container`:** Expected. Rebuild/pull the image, then restart the container or the Quadlet service.
- **Quadlet service does not start:** Run `systemctl --user daemon-reload`, then `systemctl --user start sakha.service`. On headless systems you may also need `sudo loginctl enable-linger "$(whoami)"`.
- **SELinux blocks bind mounts:** Leave the default mount behavior alone; the launcher auto-adds `:Z` on Linux when SELinux is enforcing or permissive.

## Related

- [Docker](/install/docker)
- [Gateway background process](/gateway/background-process)
- [Gateway troubleshooting](/gateway/troubleshooting)
