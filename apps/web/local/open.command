#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
case "${1:---admin}" in
  --workspace) host=work.jx.localhost; path=/ ;;
  --admin) host=admin.jx.localhost; path=/admin/ ;;
  --platform) host=admin.jx.localhost; path=/ ;;
  *) echo "用法：open.command [--workspace | --admin | --platform]" >&2; exit 2 ;;
esac
docker compose up -d web
if [[ "$host" = work.jx.localhost ]] && ! docker compose exec -T web sh -c 'test "$JX_WORKSPACE_HOST" != disabled.invalid'; then
  echo "请先部署托管工作区，并在 .env 中填写 JX_WORKSPACE_HOST。" >&2
  exit 1
fi
binding=$(docker compose port web 8080)
exec open -a "ego lite" "http://${host}:${binding##*:}${path}"
