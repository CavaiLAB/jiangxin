#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
case "${1:---workspace}" in
  --workspace) host=work.jx.localhost; path=/ ;;
  --admin) host=admin.jx.localhost; path=/admin/ ;;
  --platform) host=admin.jx.localhost; path=/ ;;
  *) echo "用法：open.command [--workspace | --admin | --platform]" >&2; exit 2 ;;
esac
if [[ ! -f ../../../distribution/node_modules/@deepseek-ai/dsh-web-frontend/dist/index.html ]]; then
  echo "请先在 distribution 目录运行 npm ci --ignore-scripts。" >&2
  exit 1
fi
docker compose up -d web
binding=$(docker compose port web 8080)
exec open -a "ego lite" "http://${host}:${binding##*:}${path}"
