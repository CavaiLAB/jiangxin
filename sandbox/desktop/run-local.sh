#!/usr/bin/env bash
# 改自 TencentCloud/CubeSandbox v0.8.0 的 examples/ubuntu-desktop，有改动。
# Apache-2.0，Copyright (C) 2026 Tencent
set -euo pipefail
cd "$(dirname "$0")"

context=$(docker context show)
endpoint=$(docker context inspect "$context" --format '{{.Endpoints.docker.Host}}')
case "$endpoint" in
  unix://*) ;;
  *) echo '请选用本机 Docker 的 Unix 套接字。' >&2; exit 1 ;;
esac

# 各次启动使用单独的网络、口令卷和宿主端口，可并行验收。
project="jx-sandbox-$(date +%s)-$$"
compose=(docker compose -f compose.yaml -p "$project")
target=${JX_DESKTOP_TARGET:-desktop}
case "$target" in
  desktop) ;;
  office) export JX_DESKTOP_TAG=${JX_DESKTOP_TAG:-office-dev} ;;
  workstation)
    export JX_DESKTOP_TAG=${JX_DESKTOP_TAG:-workstation-dev}
    compose+=(-f compose.workstation.yaml)
    ;;
  *) echo 'JX_DESKTOP_TARGET 可选 desktop、office 或 workstation。' >&2; exit 1 ;;
esac
image=$("${compose[@]}" config --images desktop)
docker build --builder "$context" --platform linux/amd64 --target "$target" -t "$image" .
cleanup() { "${compose[@]}" down -v; }
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
start=$SECONDS
"${compose[@]}" up -d --wait --wait-timeout 180
address=$("${compose[@]}" port verify 6081)
echo "验证页 http://${address}/（启动用时 $((SECONDS - start)) 秒）"
echo "桌面容器 $("${compose[@]}" ps -q desktop)"
echo "在 sandbox/desktop 目录运行 docker compose -p ${project} down -v 可停止本次验证并删除口令卷。"
trap - EXIT
