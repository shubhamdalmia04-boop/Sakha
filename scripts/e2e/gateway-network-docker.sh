#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
source "$ROOT_DIR/scripts/lib/docker-e2e-image.sh"
IMAGE_NAME="$(docker_e2e_resolve_image "sakha-gateway-network-e2e" SAKHA_GATEWAY_NETWORK_E2E_IMAGE)"
SKIP_BUILD="${SAKHA_GATEWAY_NETWORK_E2E_SKIP_BUILD:-0}"

PORT="18789"
TOKEN="e2e-$(date +%s)-$$"
NET_NAME="sakha-net-e2e-$$"
GW_NAME="sakha-gateway-e2e-$$"
DOCKER_COMMAND_TIMEOUT="${SAKHA_GATEWAY_NETWORK_DOCKER_COMMAND_TIMEOUT:-600s}"
CLIENT_TIMEOUT="${SAKHA_GATEWAY_NETWORK_CLIENT_TIMEOUT:-90s}"
CLIENT_LIMIT_ENV_ARGS=()
if [[ -n "${SAKHA_GATEWAY_NETWORK_CLIENT_CONNECT_TIMEOUT_MS+x}" ]]; then
  CLIENT_CONNECT_TIMEOUT_MS="$(
    docker_e2e_read_positive_int_env SAKHA_GATEWAY_NETWORK_CLIENT_CONNECT_TIMEOUT_MS 80000
  )"
  CLIENT_LIMIT_ENV_ARGS+=(
    -e "SAKHA_GATEWAY_NETWORK_CLIENT_CONNECT_TIMEOUT_MS=$CLIENT_CONNECT_TIMEOUT_MS"
  )
elif [[ -n "${SAKHA_GATEWAY_NETWORK_CONNECT_READY_TIMEOUT_MS+x}" ]]; then
  CONNECT_READY_TIMEOUT_MS="$(
    docker_e2e_read_positive_int_env SAKHA_GATEWAY_NETWORK_CONNECT_READY_TIMEOUT_MS 80000
  )"
  CLIENT_LIMIT_ENV_ARGS+=(
    -e "SAKHA_GATEWAY_NETWORK_CONNECT_READY_TIMEOUT_MS=$CONNECT_READY_TIMEOUT_MS"
  )
fi

cleanup() {
  docker_e2e_docker_cmd rm -f "$GW_NAME" >/dev/null 2>&1 || true
  docker_e2e_docker_cmd network rm "$NET_NAME" >/dev/null 2>&1 || true
}
trap cleanup EXIT

docker_e2e_build_or_reuse "$IMAGE_NAME" gateway-network "$ROOT_DIR/scripts/e2e/Dockerfile" "$ROOT_DIR" "" "$SKIP_BUILD"

echo "Creating Docker network..."
docker_e2e_docker_cmd network create "$NET_NAME" >/dev/null

echo "Starting gateway container..."
docker_e2e_harness_mount_args
docker_e2e_docker_cmd run -d \
  "${DOCKER_E2E_HARNESS_ARGS[@]}" \
  --name "$GW_NAME" \
  --network "$NET_NAME" \
  -e "SAKHA_GATEWAY_TOKEN=$TOKEN" \
  -e "SAKHA_SKIP_CHANNELS=1" \
  -e "SAKHA_SKIP_GMAIL_WATCHER=1" \
  -e "SAKHA_SKIP_CRON=1" \
  -e "SAKHA_SKIP_CANVAS_HOST=1" \
  "$IMAGE_NAME" \
  bash -lc "set -euo pipefail; source scripts/lib/sakha-e2e-instance.sh; entry=\"\$(sakha_e2e_resolve_entrypoint)\"; node \"\$entry\" config set gateway.controlUi.enabled false >/dev/null; sakha_e2e_exec_gateway \"\$entry\" $PORT lan /tmp/gateway-net-e2e.log" >/dev/null

echo "Waiting for gateway to come up..."
if ! docker_e2e_wait_container_bash "$GW_NAME" 180 0.5 "source scripts/lib/sakha-e2e-instance.sh; sakha_e2e_probe_tcp 127.0.0.1 $PORT"; then
  echo "Gateway failed to start"
  docker_e2e_tail_container_file_if_running "$GW_NAME" /tmp/gateway-net-e2e.log 120
  exit 1
fi

echo "Running client container (connect + health)..."
DOCKER_COMMAND_TIMEOUT="$CLIENT_TIMEOUT" run_logged gateway-network-client docker_e2e_docker_run_cmd run --rm \
  "${DOCKER_E2E_HARNESS_ARGS[@]}" \
  --network "$NET_NAME" \
  "${CLIENT_LIMIT_ENV_ARGS[@]}" \
  -e "GW_URL=ws://$GW_NAME:$PORT" \
  -e "GW_TOKEN=$TOKEN" \
  "$IMAGE_NAME" \
  node scripts/e2e/lib/gateway-network/client.mjs

echo "OK"
