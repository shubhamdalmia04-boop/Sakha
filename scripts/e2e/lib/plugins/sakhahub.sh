run_plugins_sakhahub_scenario() {
  if [ "${SAKHA_PLUGINS_E2E_SAKHAHUB:-1}" = "0" ]; then
    echo "Skipping SakhaHub plugin install and uninstall (SAKHA_PLUGINS_E2E_SAKHAHUB=0)."
  else
    echo "Testing SakhaHub plugin install and uninstall..."
    SAKHAHUB_PLUGIN_SPEC="${SAKHA_PLUGINS_E2E_SAKHAHUB_SPEC:-sakhahub:@sakha/kitchen-sink}"
    SAKHAHUB_PLUGIN_ID="${SAKHA_PLUGINS_E2E_SAKHAHUB_ID:-sakha-kitchen-sink-fixture}"
    export SAKHAHUB_PLUGIN_SPEC SAKHAHUB_PLUGIN_ID

    start_sakhahub_fixture_server() {
      local fixture_dir="$1"
      local server_log="$fixture_dir/sakhahub-fixture.log"
      local server_port_file="$fixture_dir/sakhahub-fixture-port"
      local server_pid_file="$fixture_dir/sakhahub-fixture-pid"

      sakha_plugins_validate_fixture_log_print_bytes || return $?

      node scripts/e2e/lib/sakhahub-fixture-server.cjs plugins "$server_port_file" >"$server_log" 2>&1 &
      local server_pid="$!"
      echo "$server_pid" >"$server_pid_file"
      sakha_plugins_register_fixture_pid_file "$server_pid_file"

      for _ in $(seq 1 100); do
        if [[ -s "$server_port_file" ]]; then
          export SAKHA_SAKHAHUB_URL="http://127.0.0.1:$(cat "$server_port_file")"
          return 0
        fi
        if ! kill -0 "$server_pid" 2>/dev/null; then
          sakha_plugins_print_fixture_log "$server_log"
          return 1
        fi
        sleep 0.1
      done

      sakha_plugins_print_fixture_log "$server_log"
      echo "Timed out waiting for SakhaHub fixture server." >&2
      return 1
    }

    if [[ "${SAKHA_PLUGINS_E2E_LIVE_SAKHAHUB:-0}" = "1" ]]; then
      export SAKHA_SAKHAHUB_URL="${SAKHA_SAKHAHUB_URL:-${SAKHAHUB_URL:-https://sakhahub.ai}}"
      export NPM_CONFIG_REGISTRY="${SAKHA_PLUGINS_E2E_LIVE_NPM_REGISTRY:-https://registry.npmjs.org/}"
    else
      # Keep the release-path smoke hermetic; live SakhaHub can rate-limit CI.
      if [[ -n "${SAKHA_SAKHAHUB_URL:-}" || -n "${SAKHAHUB_URL:-}" ]]; then
        echo "Ignoring ambient SakhaHub URL for fixture-mode plugin E2E; set SAKHA_PLUGINS_E2E_LIVE_SAKHAHUB=1 for live SakhaHub."
      fi
      unset SAKHA_SAKHAHUB_URL SAKHAHUB_URL
      sakhahub_fixture_dir="$(mktemp -d "$SAKHA_PLUGINS_TMP_DIR/sakha-sakhahub-fixture.XXXXXX")"
      local fixture_status=0
      start_sakhahub_fixture_server "$sakhahub_fixture_dir" || fixture_status="$?"
      if [[ "$fixture_status" -ne 0 ]]; then
        return "$fixture_status"
      fi
    fi

    node scripts/e2e/lib/plugins/assertions.mjs sakhahub-preflight

    run_plugins_sakha_logged install-sakhahub plugins install "$SAKHAHUB_PLUGIN_SPEC"
    run_plugins_sakha_capture "$SAKHA_PLUGINS_TMP_DIR/plugins-sakhahub-installed.json" plugins list --json
    run_plugins_sakha_capture "$SAKHA_PLUGINS_TMP_DIR/plugins-sakhahub-inspect.json" plugins inspect "$SAKHAHUB_PLUGIN_ID" --json

    node scripts/e2e/lib/plugins/assertions.mjs sakhahub-installed

    sakha_e2e_maybe_timeout "$SAKHA_PLUGINS_CLI_TIMEOUT" node "$SAKHA_ENTRY" plugins update "$SAKHAHUB_PLUGIN_ID" >"$SAKHA_PLUGINS_TMP_DIR/plugins-sakhahub-update.log" 2>&1
    run_plugins_sakha_capture "$SAKHA_PLUGINS_TMP_DIR/plugins-sakhahub-updated.json" plugins list --json
    run_plugins_sakha_capture "$SAKHA_PLUGINS_TMP_DIR/plugins-sakhahub-updated-inspect.json" plugins inspect "$SAKHAHUB_PLUGIN_ID" --json

    node scripts/e2e/lib/plugins/assertions.mjs sakhahub-updated

    run_plugins_sakha_logged uninstall-sakhahub plugins uninstall "$SAKHAHUB_PLUGIN_SPEC" --force
    run_plugins_sakha_capture "$SAKHA_PLUGINS_TMP_DIR/plugins-sakhahub-uninstalled.json" plugins list --json

    node scripts/e2e/lib/plugins/assertions.mjs sakhahub-removed
  fi
}
