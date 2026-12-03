#!/usr/bin/env bash
# 在另一终端运行桌面壳，使用同一份本机环境的实际地址。
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
repo="$(cd "${here}/../../.." && pwd)"
state="${JX_DEVENV_STATE:-${here}/.dev}"
case "${state}" in /*) ;; *) state="${repo}/${state}" ;; esac
cd "${repo}/apps/desktop"

if [ -z "${JX_DESKTOP_PLATFORM_ISSUER:-}" ] && [ -z "${JX_DESKTOP_PLATFORM_GATEWAY:-}" ]; then
  if [ -f "${state}/endpoints.json" ]; then
    JX_DESKTOP_PLATFORM_ISSUER="$(node -p 'require(process.argv[1]).issuer' "${state}/endpoints.json")"
    JX_DESKTOP_PLATFORM_GATEWAY="$(node -p 'require(process.argv[1]).gateway' "${state}/endpoints.json")"
  else
    echo '单独启动桌面壳。需要连接本机平台时，运行 pnpm dev 后再启动客户端。'
  fi
elif [ -z "${JX_DESKTOP_PLATFORM_ISSUER:-}" ] || [ -z "${JX_DESKTOP_PLATFORM_GATEWAY:-}" ]; then
  echo '请同时设置 JX_DESKTOP_PLATFORM_ISSUER 与 JX_DESKTOP_PLATFORM_GATEWAY。' >&2
  exit 1
fi
if [ -n "${JX_DESKTOP_PLATFORM_ISSUER:-}" ]; then
  export JX_DESKTOP_PLATFORM_ISSUER JX_DESKTOP_PLATFORM_GATEWAY
  unset JX_MODEL_BASE_URL
fi
source scripts/env.sh
if [ ! -d node_modules/electron ]; then npm ci; fi
exec bash scripts/dev.sh "$@"
