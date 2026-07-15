#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
source "$ROOT_DIR/scripts/lib/docker-e2e-image.sh"
IMAGE_NAME="$(docker_e2e_resolve_image "sakha-plugins-e2e" SAKHA_PLUGINS_E2E_IMAGE)"
SAKHA_DOCKER_E2E_LOG_PRINT_BYTES="$(
  docker_e2e_read_positive_int_env SAKHA_DOCKER_E2E_LOG_PRINT_BYTES 65536
)"
SAKHA_HUB_PREFLIGHT_BODY_MAX_BYTES="$(
  docker_e2e_read_positive_int_env SAKHA_PLUGINS_E2E_SAKHAHUB_PREFLIGHT_BODY_MAX_BYTES 1048576
)"
SAKHA_HUB_PREFLIGHT_TIMEOUT_MS="$(
  docker_e2e_read_positive_int_env SAKHA_PLUGINS_E2E_SAKHAHUB_PREFLIGHT_TIMEOUT_MS 30000
)"
PLUGINS_CLI_TIMEOUT="${SAKHA_PLUGINS_CLI_TIMEOUT:-180s}"

docker_e2e_build_or_reuse "$IMAGE_NAME" plugins

SAKHA_TEST_STATE_SCRIPT_B64="$(docker_e2e_test_state_shell_b64 plugins empty)"
DOCKER_ENV_ARGS=(
  -e COREPACK_ENABLE_DOWNLOAD_PROMPT=0
  -e "SAKHA_DOCKER_E2E_LOG_PRINT_BYTES=$SAKHA_DOCKER_E2E_LOG_PRINT_BYTES"
  -e "SAKHA_PLUGINS_E2E_SAKHAHUB_PREFLIGHT_BODY_MAX_BYTES=$SAKHA_HUB_PREFLIGHT_BODY_MAX_BYTES"
  -e "SAKHA_PLUGINS_E2E_SAKHAHUB_PREFLIGHT_TIMEOUT_MS=$SAKHA_HUB_PREFLIGHT_TIMEOUT_MS"
  -e "SAKHA_PLUGINS_CLI_TIMEOUT=$PLUGINS_CLI_TIMEOUT"
  -e "SAKHA_TEST_STATE_SCRIPT_B64=$SAKHA_TEST_STATE_SCRIPT_B64"
)
for env_name in \
  SAKHA_PLUGINS_E2E_SAKHAHUB \
  SAKHA_PLUGINS_E2E_LIVE_SAKHAHUB \
  SAKHA_PLUGINS_E2E_SAKHAHUB_SPEC \
  SAKHA_PLUGINS_E2E_SAKHAHUB_ID; do
  env_value="${!env_name:-}"
  if [[ -n "$env_value" && "$env_value" != "undefined" && "$env_value" != "null" ]]; then
    DOCKER_ENV_ARGS+=(-e "$env_name")
  fi
done
if [[ "${SAKHA_PLUGINS_E2E_LIVE_SAKHAHUB:-0}" = "1" ]]; then
  for env_name in \
    SAKHA_SAKHAHUB_URL \
    SAKHAHUB_URL \
    SAKHA_SAKHAHUB_TOKEN \
    SAKHAHUB_TOKEN \
    SAKHAHUB_AUTH_TOKEN \
    SAKHA_PLUGINS_E2E_LIVE_NPM_REGISTRY; do
    env_value="${!env_name:-}"
    if [[ -n "$env_value" && "$env_value" != "undefined" && "$env_value" != "null" ]]; then
      DOCKER_ENV_ARGS+=(-e "$env_name")
    fi
  done
fi

echo "Running plugins Docker E2E..."
docker_e2e_run_logged_print_with_harness \
  plugins-run \
  "${DOCKER_ENV_ARGS[@]}" \
  "$IMAGE_NAME" \
  bash scripts/e2e/lib/plugins/sweep.sh

echo "OK"
