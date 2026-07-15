# Sakha — a personal, local-first AI assistant

**Sakha** is a personal AI assistant you run entirely on your own devices. It's a
private fork of [OpenClaw](https://github.com/openclaw/openclaw) (MIT licensed —
see [Attribution](#attribution) below), rebuilt to run fully offline: local
LLM inference via [Ollama](https://ollama.com), local speech-to-text/text-to-speech,
Docker-sandboxed tool execution, and no cloud dependency for the core assistant loop.
Two optional features (live meeting translation, Realtime Talk voice mode) use OpenAI
because no local model is fast enough for real-time use on typical hardware — see
[SETUP-GUIDE.md](SETUP-GUIDE.md) for details. Everything else is fully local.

## Status

This is an actively-developed personal project, not a polished product. It has
been tested thoroughly on macOS. The Windows setup path exists in code but has
**not yet been verified on real Windows hardware** — see
[Windows setup](#windows-setup) below before relying on it.

## Getting started

**Not a developer?** Start with **[SETUP-GUIDE.md](SETUP-GUIDE.md)** — a
plain-language, step-by-step guide to installing and running Sakha on Windows
or macOS, written for someone who has never used a terminal before.

**Developer / source checkout:**

Runtime: **Node 22.19+ or Node 24 (recommended)**. Package manager: **pnpm**
(this is a pnpm workspace; plain `npm install` at the repo root is not
supported).

```bash
git clone https://github.com/shubhamdalmia04-boop/Sakha.git
cd sakha
pnpm install
pnpm build

node sakha.mjs onboard      # guided first-time setup
node sakha.mjs gateway run --port 18789
```

You'll also need, running locally, before onboarding:

- **[Ollama](https://ollama.com)** — the local model runtime. Pull at least a
  main chat model (e.g. `ollama pull qwen2.5:7b`) and an embedding model for
  memory search (`ollama pull qwen3-embedding:0.6b`).
- **[Docker Desktop](https://www.docker.com/products/docker-desktop)** — sandboxes
  any code the agent runs, so a mistake can't touch the rest of your machine.

## Windows setup

There are three Windows-specific resources, for three different purposes:

- **[scripts/windows-installer](scripts/windows-installer)** — builds
  `Sakha-Setup.exe`, a real, standalone Windows installer (wizard: pick a
  folder, extract, optionally run first-time setup). Build it yourself with
  `scripts/windows-installer/build-installer.sh` (runs on macOS/Linux, needs
  Docker). Compiles cleanly and produces a valid signed-format PE executable,
  but has **not been run on real Windows hardware** — see that folder's
  README for exactly what's verified vs. not.
- **[scripts/windows-quickstart.ps1](scripts/windows-quickstart.ps1)** —
  the bootstrap script the installer runs on Finish; also runnable by hand
  if you'd rather skip the installer and just `git clone` + run a script.
  installs Node/Ollama/Docker and builds the project. **Unverified on real
  Windows hardware** — written and unit-tested for its pure logic (version
  parsing, generated launcher script), but the actual `winget install` calls
  and end-to-end flow have not been run on a real Windows machine. Report
  exact error text if something fails.
- **[WINDOWS-SETUP.md](WINDOWS-SETUP.md)** — a deeper runbook for validating
  the Windows-specific plugins (Outlook calendar/mail integration via COM
  automation, photo/video ingestion), for once the base install is working.

## macOS companion app

There's a native SwiftUI menu-bar app at [`apps/macos`](apps/macos) — a real
GUI (dock icon, Settings window, voice overlay) on top of the same gateway,
not just the terminal/CLI path above. It's not yet a double-click installer:
building it needs the same Swift/Xcode tooling tier as any macOS app
development, and packaging currently produces an ad-hoc-signed
`dist/Sakha.app` (no Apple Developer Program certificate is set up for this
project yet, so macOS permission prompts won't persist across rebuilds until
that's in place).

```bash
scripts/restart-mac.sh --no-sign   # build, package, and relaunch for local dev
scripts/package-mac-app.sh          # just the packaging step, produces dist/Sakha.app
```

See [`apps/macos/README.md`](apps/macos/README.md) for signing options and
troubleshooting.

## iOS and Android companion apps

There are also native apps at [`apps/ios`](apps/ios) (SwiftUI, with a
Watch app and Live Activity widget) and [`apps/android`](apps/android)
(Kotlin/Compose) that talk to the same gateway. Both compile from source
(verified: `swift build` for iOS's shared package, and a real
`./gradlew :app:compileThirdPartyDebugKotlin` for Android). Neither has been
published to the App Store or Play Store — building and installing them
means going through Xcode/Android Studio yourself. See
[`apps/ios/README.md`](apps/ios/README.md) and
[`apps/android/README.md`](apps/android/README.md) for setup.

## What's actually built vs. what's still missing

Built and working on macOS: WhatsApp messaging, calendar read/write, local
voice (wake word, live translation), meeting recording + structured recall,
camera-based visual Q&A, local memory search across ingested sources, web
research, a policy/audit layer gating what the agent can do, and a Docker
sandbox for tool execution.

Known gaps (see code/docs for current state, not marketing claims):

- Photo library ingestion on macOS is blocked on an unresolved system
  permission issue.
- Mail and video ingestion exist for Windows only, not yet built for macOS.
- Windows plugins are built but unverified on real hardware (see above).

## Security model

- By default, the `main` agent session runs tools directly on the host —
  appropriate only because it's a single-user personal assistant, not a
  shared or multi-tenant system.
- Non-`main` sessions (spawned subagents, cron jobs, anything not the direct
  owner conversation) run inside a Docker sandbox by default.
- Inbound messages from anyone other than the owner are treated as untrusted:
  unrecognized senders on a DM channel get a pairing challenge rather than
  being auto-processed, and outbound messages to third parties require
  explicit trust before the agent will send them unprompted.
- There's a master lockdown switch (`node sakha.mjs jarvis-policy lockdown on`)
  that immediately blocks every tool call and halts active runs.

Read the actual config and policy code in `extensions/jarvis-policy/` before
trusting this with anything sensitive — this paragraph is a summary, not a
substitute for reading what the code does.

## Configuration

Minimal `~/.sakha/sakha.json`:

```json
{
  "agents": {
    "defaults": { "model": "ollama/<your-model>" }
  }
}
```

Config lives at `~/.sakha/sakha.json`. Agent workspace defaults to
`~/.sakha/workspace`. See `src/config/` for the full schema.

## Attribution

Sakha is a fork of [OpenClaw](https://github.com/openclaw/openclaw), licensed
under the MIT License. The original copyright notice is preserved in
[LICENSE](LICENSE). Third-party notices for other incorporated code are in
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). This fork has been
substantially rebranded and reconfigured for personal, offline, single-user
use — most of the underlying architecture (gateway, channel plugins, agent
runtime, sandboxing) originates from the upstream project.

## License

MIT — see [LICENSE](LICENSE).
