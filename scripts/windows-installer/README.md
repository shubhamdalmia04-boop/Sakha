# Sakha Windows installer

Builds `Sakha-Setup.exe`: a real, standalone NSIS installer for Windows,
built on macOS/Linux (no Windows machine required to build it).

## What it does

1. Wizard extracts the bundled Sakha source into a folder you choose
   (default `%USERPROFILE%\Sakha`).
2. On Finish, offers to run `windows-quickstart.ps1` in a normal console
   window - it installs Node.js, pnpm, Ollama, and Docker Desktop via
   `winget`, builds Sakha, creates a `Start-Sakha.cmd` launcher, and runs
   first-time setup (`node sakha.mjs onboard`).
3. Registers an uninstaller in Add/Remove Programs.

The installer itself is fully self-contained (no network needed to extract
the app). The optional post-install setup step needs internet, same as
running `windows-quickstart.ps1` by hand - Node/Ollama/Docker/model
downloads aren't bundled (multi-gigabyte, impractical to ship inside the
installer).

## Build it

```sh
brew install --cask docker   # if you don't already have Docker Desktop
scripts/windows-installer/build-installer.sh
```

Output: `dist-installer/Sakha-Setup.exe`.

### Why Docker, not a native NSIS compiler

`brew install makensis` installs fine, but its `LoadLanguageFile` (which
every MUI-based installer needs) crashes with `std::bad_alloc` on this
machine - confirmed in isolation with a minimal repro script, not specific
to this installer's content. Debian's `nsis` package (3.08) compiles the
exact same script without issue, so the build script runs `makensis` inside
a throwaway `debian:bookworm` container instead. This is also the same
approach several CI pipelines use for cross-compiling NSIS installers on
Linux, so it's a well-trodden path, not a workaround unique to this repo.

## What's verified vs. not

- **Verified**: `makensis` compiles the script with zero errors/warnings
  (beyond one informational language-macro-ordering note); the output file
  has correct `MZ`/`PE` headers and is identified by `file` as a genuine
  "Nullsoft Installer self-extracting archive, PE32 executable... for MS
  Windows."
- **Not verified**: has not been run on real Windows hardware. The
  extraction/wizard flow (NSIS itself, widely used) is very unlikely to have
  issues; the higher-risk part is the bundled `windows-quickstart.ps1`
  (winget package installs, Ollama pulls, pnpm build), which carries the
  same "unverified on real hardware" caveat it already had on its own.

If you run this on a real Windows machine and something fails, the exact
error text is the most useful thing to report.

## Payload contents

Everything `git`-tracks except `apps/` (native macOS/iOS/Android companion
apps - irrelevant on Windows, not a pnpm workspace member so excluding it
doesn't break `pnpm install`) and `.github/` (CI workflow metadata, not
needed at runtime). Staged size is ~230 MB uncompressed source; the
compiled installer compresses that to ~32 MB via LZMA.
