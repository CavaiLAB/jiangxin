#!/usr/bin/env bash
# 在 Jx-Sandbox（CubeSandbox 工作桌面容器）内免用户配置启动 DSH Web 工作台。
#
# 启动时自动向平台模型服务拉取 /api/models/dsh-runtime/effective 运行时与默认插件策略补丁
# （由 distribution/bin/jx-dsh 调用 jx-sync-runtime-policy.mjs 完成），将状态与共享目录隔离在
# 容器用户自己的 /home/user/.local/share/jx-dsh 下，工作目录默认指向 /home/user/workspace。
set -euo pipefail

dist_dir="${JX_DISTRIBUTION_DIR:-/opt/jx/distribution}"
if [ ! -x "${dist_dir}/bin/jx-dsh" ]; then
  echo "start-dsh-in-sandbox: 找不到发行启动器 ${dist_dir}/bin/jx-dsh" >&2
  exit 2
fi

state_root="${JX_SANDBOX_DSH_STATE:-${HOME:-/home/user}/.local/share/jx-dsh}"
workspace_dir="${JX_WORKSPACE:-/home/user/workspace}"
listen_host="${JX_SANDBOX_DSH_HOST:-127.0.0.1}"
listen_port="${JX_SANDBOX_DSH_PORT:-3180}"

mkdir -p "${state_root}/home" "${state_root}/agents-home" "${state_root}/documents" "${workspace_dir}"
cd "${workspace_dir}"

export DSH_HOME="${DSH_HOME:-${state_root}/home}"
export DSH_AGENTS_HOME="${DSH_AGENTS_HOME:-${state_root}/agents-home}"
export JX_DOCUMENTS_DIR="${JX_DOCUMENTS_DIR:-${state_root}/documents}"
export JX_MODEL_API_KEY="${JX_MODEL_API_KEY:-jx-local-mock-key-not-a-secret}"

exec "${dist_dir}/bin/jx-dsh" --profile web \
  --host "${listen_host}" \
  --port "${listen_port}" \
  --no-open \
  "$@"
