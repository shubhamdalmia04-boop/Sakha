#!/usr/bin/env bash

set -euo pipefail

usage() {
  echo "usage: bash scripts/plugin-sakhahub-publish.sh [--dry-run|--publish|--pack] <package-dir>"
}

if [[ "${1:-}" == "--help" || "${1:-}" == "-h" ]]; then
  usage
  exit 0
fi

mode="${1:-}"
script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
repo_root="$(cd "${script_dir}/.." && pwd)"
invocation_root="$(pwd)"

if [[ "${mode}" != "--dry-run" && "${mode}" != "--publish" && "${mode}" != "--pack" ]]; then
  usage >&2
  exit 2
fi
shift

if [[ "${1:-}" == "--" ]]; then
  shift
fi
package_dir=""
if [[ "$#" -gt 0 ]]; then
  case "$1" in
    -*) echo "unexpected plugin SakhaHub package-dir option: $1" >&2; exit 2 ;;
    *) package_dir="$1"; shift ;;
  esac
fi
if [[ -z "${package_dir}" ]]; then
  echo "missing package dir" >&2
  exit 2
fi
if [[ "$#" -gt 0 ]]; then
  echo "unexpected plugin SakhaHub publish argument: $1" >&2
  exit 2
fi

if [[ ! "${package_dir}" =~ ^extensions/[a-z0-9][a-z0-9._-]*$ ]]; then
  echo "invalid package dir: ${package_dir}" >&2
  exit 2
fi

package_source="${invocation_root}/${package_dir}"

if [[ ! -f "${package_source}/package.json" ]]; then
  echo "package.json not found under ${package_dir}" >&2
  exit 2
fi

if ! command -v sakhahub >/dev/null 2>&1; then
  echo "sakhahub CLI is required on PATH" >&2
  exit 1
fi

package_name="$(node -e 'const pkg = require(require("node:path").resolve(process.argv[1], "package.json")); console.log(pkg.name)' "${package_source}")"
package_version="$(node -e 'const pkg = require(require("node:path").resolve(process.argv[1], "package.json")); console.log(pkg.version)' "${package_source}")"
publish_tag="${PACKAGE_TAG:-latest}"
source_repo="${SOURCE_REPO:-${GITHUB_REPOSITORY:-sakha/sakha}}"
source_commit="${SOURCE_COMMIT:-$(git -C "${invocation_root}" rev-parse HEAD)}"
source_ref="${SOURCE_REF:-$(git -C "${invocation_root}" symbolic-ref -q HEAD || true)}"
sakhahub_workdir="${CLAWDHUB_WORKDIR:-${SAKHAHUB_WORKDIR:-${invocation_root}}}"
manual_override_reason="${SAKHA_SAKHAHUB_MANUAL_OVERRIDE_REASON:-}"

pack_dir="$(mktemp -d "${RUNNER_TEMP:-/tmp}/sakha-sakhahub-pack.XXXXXX")"
cleanup() {
  rm -rf "${pack_dir}"
}
trap cleanup EXIT

pack_cmd=(
  sakhahub
  --workdir
  "${sakhahub_workdir}"
  package
  pack
  "${package_source}"
  --pack-destination
  "${pack_dir}"
  --json
)

build_package_runtime() {
  if [[ "${SAKHA_PLUGIN_NPM_RUNTIME_BUILD:-1}" == "0" || "${SAKHA_PLUGIN_NPM_RUNTIME_BUILD:-1}" == "false" ]]; then
    echo "Package-local runtime build: skipped"
    return
  fi
  echo "Package-local runtime build: ${package_dir}"
  node "${repo_root}/scripts/lib/plugin-npm-runtime-build.mjs" "${package_dir}" >&2
}

echo "Resolved package dir: ${package_dir}"
echo "Resolved package source: ${package_source}"
echo "Resolved package name: ${package_name}"
echo "Resolved package version: ${package_version}"
echo "Resolved publish tag: ${publish_tag}"
echo "Resolved source repo: ${source_repo}"
echo "Resolved source commit: ${source_commit}"
echo "Resolved source ref: ${source_ref:-<missing>}"
echo "Resolved SakhaHub workdir: ${sakhahub_workdir}"
echo "Publish auth: GitHub Actions OIDC via SakhaHub short-lived token"

printf 'Pack command: SAKHAHUB_WORKDIR=%q' "${sakhahub_workdir}"
printf ' %q' "${pack_cmd[@]}"
printf '\n'

build_package_runtime

pack_json="${pack_dir}/pack.json"
SAKHAHUB_WORKDIR="${sakhahub_workdir}" \
  node "${repo_root}/scripts/lib/plugin-npm-package-manifest.mjs" --run "${package_dir}" -- \
  "${pack_cmd[@]}" > "${pack_json}"
pack_output="$(cat "${pack_json}")"
printf '%s\n' "${pack_output}"

pack_path="$(
  PACK_OUTPUT="${pack_output}" node --input-type=module <<'EOF'
import { resolve } from "node:path";

const raw = process.env.PACK_OUTPUT ?? "";
let parsed;
try {
  parsed = JSON.parse(raw);
} catch (error) {
  console.error(`sakhahub package pack did not return JSON: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
if (!parsed || typeof parsed.path !== "string" || parsed.path.trim() === "") {
  console.error("sakhahub package pack output did not include a tarball path.");
  process.exit(1);
}
console.log(resolve(parsed.path));
EOF
)"

if [[ ! -f "${pack_path}" ]]; then
  echo "SakhaPack tarball not found: ${pack_path}" >&2
  exit 1
fi

echo "Resolved SakhaPack: ${pack_path}"

if [[ "${mode}" == "--pack" ]]; then
  output_dir="${SAKHA_SAKHAHUB_PACK_OUTPUT_DIR:-}"
  if [[ -z "${output_dir}" ]]; then
    echo "SAKHA_SAKHAHUB_PACK_OUTPUT_DIR is required for --pack" >&2
    exit 2
  fi
  mkdir -p "${output_dir}"
  output_path="${output_dir}/$(basename "${pack_path}")"
  cp "${pack_path}" "${output_path}"
  echo "Packed SakhaPack: ${output_path}"
  exit 0
fi

publish_cmd=(
  sakhahub
  --workdir
  "${sakhahub_workdir}"
  package
  publish
  "${pack_path}"
  --tags
  "${publish_tag}"
  --source-repo
  "${source_repo}"
  --source-commit
  "${source_commit}"
  --source-path
  "${package_dir}"
)

if [[ -n "${source_ref}" ]]; then
  publish_cmd+=(
    --source-ref
    "${source_ref}"
  )
fi

if [[ -n "${manual_override_reason}" ]]; then
  publish_cmd+=(
    --manual-override-reason
    "${manual_override_reason}"
  )
fi

printf 'Publish command: SAKHAHUB_WORKDIR=%q' "${sakhahub_workdir}"
printf ' %q' "${publish_cmd[@]}"
printf '\n'

if [[ "${mode}" == "--dry-run" ]]; then
  SAKHAHUB_WORKDIR="${sakhahub_workdir}" "${publish_cmd[@]}" --dry-run
  exit 0
fi

publish_log="${pack_dir}/publish.log"
for attempt in $(seq 1 "${SAKHA_SAKHAHUB_PUBLISH_ATTEMPTS:-8}"); do
  if SAKHAHUB_WORKDIR="${sakhahub_workdir}" "${publish_cmd[@]}" > >(tee "${publish_log}") 2>&1; then
    exit 0
  fi
  if ! grep -Eqi "rate limit|too many requests|\\b429\\b" "${publish_log}"; then
    exit 1
  fi
  echo "SakhaHub publish hit a rate limit; retrying (${attempt}/${SAKHA_SAKHAHUB_PUBLISH_ATTEMPTS:-8})." >&2
  sleep "${SAKHA_SAKHAHUB_PUBLISH_RETRY_DELAY_SECONDS:-60}"
done

echo "SakhaHub publish failed after ${SAKHA_SAKHAHUB_PUBLISH_ATTEMPTS:-8} attempts." >&2
exit 1
