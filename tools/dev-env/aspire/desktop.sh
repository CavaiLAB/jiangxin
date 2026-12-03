#!/usr/bin/env bash
# 在另一终端运行桌面壳，使用同一份本机环境的实际地址。
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
repo="$(cd "${here}/../../.." && pwd)"
state="${JX_DEVENV_STATE:-${here}/.dev}"
case "${state}" in /*) ;; *) state="${repo}/${state}" ;; esac
cd "${repo}/apps/desktop"

if [ -z "${JX_DESKTOP_PLATFORM_ISSUER:-}" ] && [ -z "${JX_DESKTOP_PLATFORM_GATEWAY:-}" ]; then
  pair="$(node "${here}/desktop-endpoints.mjs" "${state}")"
  if [ -z "${pair}" ] && [ -n "${JX_DEVENV_STATE:-}" ] && [ ! -e "${state}/.apphost.lock" ] && [ -f "${state}/ports.env" ]; then
    pair="$(JX_DEVENV_STATE="${state}" bash "${here}/../dev-env.sh" desktop-endpoints)"
  fi
  if [ -n "${pair}" ]; then
    read -r JX_DESKTOP_PLATFORM_ISSUER JX_DESKTOP_PLATFORM_GATEWAY <<< "${pair}"
    printf 'platform（桌面登录） %s  gateway（平台 API） %s\n' "${JX_DESKTOP_PLATFORM_ISSUER}" "${JX_DESKTOP_PLATFORM_GATEWAY}"
  else
    echo '当前状态目录没有运行中的平台，单独启动桌面壳。联调平台请先运行 pnpm dev，再启动客户端。'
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
