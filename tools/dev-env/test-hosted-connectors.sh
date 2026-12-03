#!/usr/bin/env bash
# 托管工作区连接器的整条链路。构建产物可复用，账号、专库、网络和浏览器随本轮清理。
set -euo pipefail
root="$(cd "$(dirname "$0")/../.." && pwd -P)"
kun="$(cd "${JX_DEVENV_KUN_ROOT:-${root}/../kun}" && pwd -P)"
cd "${root}"
[ -f "${kun}/tests/Kun.Identity.Server.Tests/connection-vault-cache-audit.sql" ] || { echo '需要包含 S1-QA-035 的 Kun 源码。' >&2; exit 2; }
case "${DOCKER_HOST:-}" in ""|unix:///*) ;; *) echo '请使用本机 Docker Unix socket。' >&2; exit 2 ;; esac
endpoint="$(docker context inspect --format '{{.Endpoints.docker.Host}}')"
if [ -z "${DOCKER_CONTEXT:-}" ] && [ -n "${DOCKER_HOST:-}" ]; then endpoint="${DOCKER_HOST}"; fi
case "${endpoint}" in unix:///*) ;; *) echo '请使用本机 Docker Unix socket。' >&2; exit 2 ;; esac
sock="${endpoint#unix://}"
runner="jx-hosted-$(node -p 'require("node:crypto").randomBytes(8).toString("hex")')"
state="$(mktemp -d "${TMPDIR:-/tmp}/jx-hosted-data.XXXXXXXX")"
state="$(cd "${state}" && pwd -P)"
label="cn.jiangxin.hosted=${runner}"
cleanup() {
  local result=$? name
  trap - EXIT
  set +e
  for name in $(docker ps -a --filter "label=${label}" --format '{{.Names}}'); do
    if [ "${name}" != "${runner}" ]; then docker rm -fv "${name}" >/dev/null; fi
  done
  if docker container inspect "${runner}" >/dev/null 2>&1; then docker rm -fv "${runner}" >/dev/null; fi
  for name in $(docker network ls -q --filter "label=${label}"); do docker network rm "${name}" >/dev/null; done
  for name in $(docker volume ls -q --filter "label=${label}"); do docker volume rm "${name}" >/dev/null; done
  rm -rf -- "${state}" || result=1
  local leftover
  leftover="$(docker ps -aq --filter "label=${label}" && docker network ls -q --filter "label=${label}" && docker volume ls -q --filter "label=${label}")" || result=1
  if [ -n "${leftover}" ] || [ -e "${state}" ]; then echo '本轮临时资源未能全部清理。' >&2; result=1; fi
  exit "${result}"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
printf '%s\n' '构建门户、托管镜像和本地 Kun 宿主。'
if [ "${JX_DEVENV_SKIP_BUILD:-0}" != 1 ]; then
  (cd "${kun}" && dotnet build hosts/Kun.Platform.Host/Kun.Platform.Host.csproj -c Release -nologo -v quiet &&
    dotnet build hosts/Kun.Gateway.Host/Kun.Gateway.Host.csproj -c Release -p:PublishAot=false -nologo -v quiet &&
    dotnet build "${root}/services/workspace/Workspace.csproj" -c Release "-p:KunRoot=${kun}" -nologo -v quiet)
  pnpm --filter @jx/console build:auth
  pnpm --filter @jx/console build:admin
fi
dsh="${JX_HOSTED_DSH_IMAGE:-jx-workspace-dsh:acceptance}"
if [ -z "${JX_HOSTED_DSH_IMAGE:-}" ]; then docker build -q -f apps/web/managed/Dockerfile -t "${dsh}" . >/dev/null; fi
docker build -q -t jx-connector-acceptance:local -f tools/dev-env/hosted/Dockerfile tools/dev-env/hosted >/dev/null
docker network create --internal --label "${label}" "${runner}" >/dev/null
docker run --rm --init --name "${runner}" --hostname "${runner}" --network "${runner}" --label "${label}" \
  --mount "type=bind,source=${sock},target=/var/run/docker.sock" \
  --mount "type=bind,source=${root},target=${root},readonly" --mount "type=bind,source=${kun},target=${kun},readonly" \
  --mount "type=bind,source=${state},target=${state}" --workdir "${root}" \
  -e "TMPDIR=${state}" -e "JX_DEVENV_HOSTED_RUNNER=${runner}" -e "JX_DEVENV_KUN_ROOT=${kun}" \
  -e JX_DEVENV_SKIP_BUILD=1 -e "JX_HOSTED_DSH_IMAGE=${dsh}" -e PLAYWRIGHT_BROWSERS_PATH=/ms-playwright \
  jx-connector-acceptance:local node tools/dev-env/test-connections.mjs --hosted
