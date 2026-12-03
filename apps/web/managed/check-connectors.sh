#!/usr/bin/env bash
# 使用本地已构建的托管镜像，独立内网中运行 DSH 和仓库的假连接器。
set -euo pipefail
root="$(cd "$(dirname "$0")/../../.." && pwd)"
fixture="$(mktemp -d)"
network="jx-connector-$(node -p "require('node:crypto').randomBytes(8).toString('hex')")"
cleanup() {
  docker network rm "$network" >/dev/null 2>&1 || true
  rm -rf -- "$fixture"
}
trap cleanup EXIT
node -e "require('node:fs').writeFileSync(process.argv[1],require('node:crypto').randomBytes(32).toString('base64url'),{mode:0o444})" "$fixture/ticket"
docker network create --internal "$network" >/dev/null
docker run --rm -i --network "$network" --add-host workspace-portal:127.0.0.1 --read-only \
  --tmpfs /tmp --tmpfs /state:exec,uid=1000,gid=1000,mode=700 --tmpfs /run/instance:uid=1000,gid=1000,mode=700 \
  --mount "type=bind,source=$fixture/ticket,target=/run/secrets/workspace-ticket,readonly" \
  --mount "type=bind,source=$root/apps/web/managed/test-connectors.json,target=/etc/jiangxin/connectors.json,readonly" \
  --mount "type=bind,source=$root/tools/mock-connector,target=/fixture/mock-connector,readonly" \
  --entrypoint node "${1:?请提供已构建的托管镜像}" --input-type=module < "$root/apps/web/managed/smoke.mjs"
