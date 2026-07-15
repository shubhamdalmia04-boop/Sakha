#!/usr/bin/env bash
set -euo pipefail

# Builds Sakha-Setup.exe, a real Windows NSIS installer, from this repo's
# git-tracked source. Runs on macOS/Linux via the `makensis` cross-compiler
# (brew install makensis) - no Windows machine is needed to produce the
# .exe. The resulting installer has NOT been run on real Windows hardware;
# report the exact error text if a step fails there.

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
INSTALLER_DIR="$ROOT_DIR/scripts/windows-installer"
OUT_DIR="$ROOT_DIR/dist-installer"
STAGE_DIR="$(mktemp -d)"

cleanup() { rm -rf "$STAGE_DIR"; }
trap cleanup EXIT

if ! command -v docker >/dev/null 2>&1; then
  echo "docker not found. Install Docker Desktop, or install a native makensis" >&2
  echo "(brew install makensis) if it works on your machine - the Homebrew" >&2
  echo "bottle crashes with std::bad_alloc on LoadLanguageFile on this machine," >&2
  echo "so this script uses Debian's nsis package in a container instead." >&2
  exit 1
fi

echo "==> Staging tracked source (excluding apps/, .github/ - not needed on Windows)..."
PAYLOAD_DIR="$STAGE_DIR/payload"
mkdir -p "$PAYLOAD_DIR"
cd "$ROOT_DIR"
git ls-files | grep -v '^apps/' | grep -v '^\.github/' > "$STAGE_DIR/filelist.txt"
rsync -a --files-from="$STAGE_DIR/filelist.txt" "$ROOT_DIR/" "$PAYLOAD_DIR/"

echo "==> Adding installer launcher (Run-Setup.cmd)..."
cp "$INSTALLER_DIR/Run-Setup.cmd" "$PAYLOAD_DIR/Run-Setup.cmd"

payload_size=$(du -sh "$PAYLOAD_DIR" | cut -f1)
echo "==> Payload staged: $payload_size"

echo "==> Compiling installer with makensis (Debian container - the macOS"
echo "    Homebrew bottle crashes with std::bad_alloc on LoadLanguageFile)..."
mkdir -p "$OUT_DIR"
docker run --rm \
  -v "$STAGE_DIR:/stage" \
  -v "$INSTALLER_DIR:/installer:ro" \
  -v "$OUT_DIR:/out" \
  -w /work \
  debian:bookworm \
  bash -c "apt-get update -qq && apt-get install -y -qq nsis >/dev/null && \
    makensis -DPAYLOAD_DIR=/stage/payload -DOUT_FILE=/out/Sakha-Setup.exe /installer/sakha-installer.nsi"

echo ""
echo "Built: $OUT_DIR/Sakha-Setup.exe"
ls -lh "$OUT_DIR/Sakha-Setup.exe"
echo ""
echo "NOTE: compiled successfully but not yet run on real Windows hardware."
