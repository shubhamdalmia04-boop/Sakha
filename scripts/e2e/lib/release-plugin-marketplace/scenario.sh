#!/usr/bin/env bash
set -euo pipefail
trap "" PIPE
export TERM=xterm-256color
export NO_COLOR=1

source scripts/lib/sakha-e2e-instance.sh

sakha_e2e_eval_test_state_from_b64 "${SAKHA_TEST_STATE_SCRIPT_B64:?missing SAKHA_TEST_STATE_SCRIPT_B64}"
sakha_e2e_install_trash_shim

export NPM_CONFIG_PREFIX="$HOME/.npm-global"
export PATH="$NPM_CONFIG_PREFIX/bin:$PATH"
export npm_config_loglevel=error
export npm_config_fund=false
export npm_config_audit=false

dump_debug_logs() {
  local status="$1"
  echo "release plugin marketplace failed with exit code $status" >&2
  sakha_e2e_dump_logs \
    /tmp/sakha-release-plugin-marketplace-install.log \
    /tmp/sakha-release-plugin-marketplace-onboard.log \
    /tmp/sakha-release-plugin-marketplace-list.json \
    /tmp/sakha-release-plugin-marketplace-install-plugin.log \
    /tmp/sakha-release-plugin-marketplace-cli-v1.log \
    /tmp/sakha-release-plugin-marketplace-update-dry-run.log \
    /tmp/sakha-release-plugin-marketplace-update.log \
    /tmp/sakha-release-plugin-marketplace-cli-v2.log \
    /tmp/sakha-release-plugin-marketplace-uninstall.log \
    /tmp/sakha-release-plugin-marketplace-cli-after-uninstall.log
}
trap 'status=$?; dump_debug_logs "$status"; exit "$status"' ERR

sakha_e2e_install_package /tmp/sakha-release-plugin-marketplace-install.log
command -v sakha >/dev/null
sakha_e2e_enable_sakha_cli_timeout

sakha onboard \
  --non-interactive \
  --accept-risk \
  --flow quickstart \
  --mode local \
  --auth-choice skip \
  --skip-daemon \
  --skip-ui \
  --skip-channels \
  --skip-skills \
  --skip-health >/tmp/sakha-release-plugin-marketplace-onboard.log 2>&1

marketplace_root="$HOME/.claude/plugins/marketplaces/release-fixture-marketplace"
mkdir -p "$HOME/.claude/plugins" "$marketplace_root/.claude-plugin"
node scripts/e2e/lib/release-scenarios/write-cli-plugin.mjs \
  "$marketplace_root/plugins/release-marketplace-plugin" \
  release-marketplace-plugin \
  0.0.1 \
  release.marketplace.v1 \
  "Release Marketplace Plugin" \
  release-market \
  "release-marketplace-plugin:v1"
node scripts/e2e/lib/release-scenarios/write-cli-plugin.mjs \
  "$marketplace_root/plugins/release-marketplace-other" \
  release-marketplace-other \
  0.0.1 \
  release.marketplace.other \
  "Release Marketplace Other" \
  release-market-other \
  "release-marketplace-other:v1"
node scripts/e2e/lib/release-scenarios/write-marketplace.mjs \
  "$marketplace_root" \
  release-fixtures \
  release-marketplace-plugin \
  release-marketplace-other

sakha plugins marketplace list release-fixtures --json >/tmp/sakha-release-plugin-marketplace-list.json
node scripts/e2e/lib/release-scenarios/assertions.mjs assert-file-contains /tmp/sakha-release-plugin-marketplace-list.json release-marketplace-plugin

sakha plugins install release-marketplace-plugin@release-fixtures >/tmp/sakha-release-plugin-marketplace-install-plugin.log 2>&1
sakha release-market ping >/tmp/sakha-release-plugin-marketplace-cli-v1.log 2>&1
node scripts/e2e/lib/release-scenarios/assertions.mjs assert-file-contains /tmp/sakha-release-plugin-marketplace-cli-v1.log "release-marketplace-plugin:v1"

node scripts/e2e/lib/release-scenarios/write-cli-plugin.mjs \
  "$marketplace_root/plugins/release-marketplace-plugin" \
  release-marketplace-plugin \
  0.0.2 \
  release.marketplace.v2 \
  "Release Marketplace Plugin" \
  release-market \
  "release-marketplace-plugin:v2"
sakha plugins update release-marketplace-plugin --dry-run >/tmp/sakha-release-plugin-marketplace-update-dry-run.log 2>&1
sakha plugins update release-marketplace-plugin >/tmp/sakha-release-plugin-marketplace-update.log 2>&1
sakha release-market ping >/tmp/sakha-release-plugin-marketplace-cli-v2.log 2>&1
node scripts/e2e/lib/release-scenarios/assertions.mjs assert-file-contains /tmp/sakha-release-plugin-marketplace-cli-v2.log "release-marketplace-plugin:v2"

sakha plugins uninstall release-marketplace-plugin --force >/tmp/sakha-release-plugin-marketplace-uninstall.log 2>&1
if sakha release-market ping >/tmp/sakha-release-plugin-marketplace-cli-after-uninstall.log 2>&1; then
  echo "release-market CLI should be gone after uninstall" >&2
  exit 1
fi
node scripts/e2e/lib/release-scenarios/assertions.mjs assert-plugin-uninstalled release-marketplace-plugin release-market

echo "Release plugin marketplace scenario passed."
