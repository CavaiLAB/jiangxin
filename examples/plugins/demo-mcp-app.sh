#!/usr/bin/env bash
# 在浏览器里亲眼看 @jx/mcp-apps 把 Excalidraw 的图画在对话里和右栏的「界面」页签里：
# Excalidraw 和假模型在后台跑，DSH Web 端在前台跑（它打印的带令牌的地址就是入口）。
#
# 用法：examples/plugins/demo-mcp-app.sh
# 打开 DSH 打印的 http://127.0.0.1:<端口>/?token=… ，在输入框里发这一行：
#   MOCK_CALL mcp__excalidraw__create_view @order-architecture
# 假模型会把「订单服务」这张分层架构图的入参一段一段写出来（整轮十几秒），对话里那一条工具调用就是 Excalidraw 的界面，
# 看得到画的过程；右栏的「界面」页签同时自动打开（窗口宽于 768px 时）。这一轮结束后 DSH 会把对话里那一条折叠起来，
# 图还在右栏；点「已完成，用时 N 秒」，再点「已调用工具」，对话里那一条也能再看到。
# 要用普通浏览器（Chrome、Edge、Safari 等）打开：有的桌面应用自带的浏览器面板不让页面里的子框加载，
# 在那里面只会看到「界面没有在 15 秒内启动」的提示。
# Ctrl+C 停 DSH；脚本退出时按记下的进程号停掉 Excalidraw 和假模型。
#
# 前提：发行目录装过依赖；开源版 Excalidraw MCP 已构建（见 README.md）；仓库根目录 pnpm install 过；能访问 https://esm.sh
# （Excalidraw 的界面运行时从那里加载 React 和 Excalidraw 库）。
# 可调的环境变量：EXCALIDRAW_MCP_DIR、EXCALIDRAW_PORT（默认 3001）、JX_WEB_PORT（默认 3181）、MOCK_MODEL_PORT（默认 3191）。
# 状态目录：distribution/.dev/mcp-app-demo/，每次启动清空重来。
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
root="$(cd "$here/../.." && pwd)"
dist="$root/distribution"
state="$dist/.dev/mcp-app-demo"
mount="$dist/.dev/plugins/mcp-apps"
excalidraw_dir="${EXCALIDRAW_MCP_DIR:-$root/upstream/excalidraw-mcp}"
excalidraw_port="${EXCALIDRAW_PORT:-3001}"
web_port="${JX_WEB_PORT:-3181}"
model_port="${MOCK_MODEL_PORT:-3191}"

say() { printf 'demo-mcp-app: %s\n' "$*" >&2; }
die() { say "$*"; exit 2; }

[ -x "$dist/node_modules/.bin/dsh" ] || die "发行目录还没装依赖：(cd distribution && npm ci --ignore-scripts)"
[ -f "$excalidraw_dir/dist/index.js" ] || die "找不到构建好的开源版 Excalidraw MCP：${excalidraw_dir}/dist/index.js。准备方法见 examples/plugins/README.md"
[ -x "$root/plugins/mcp-apps/node_modules/.bin/jx-dsh-plugin-build" ] || die "先在仓库根目录 pnpm install"
for port in "$excalidraw_port" "$web_port" "$model_port"; do
  if node -e "require('node:net').connect(Number(process.argv[1]), '127.0.0.1').on('connect', () => process.exit(0)).on('error', () => process.exit(1))" "$port"; then
    die "端口 ${port} 已经被占用。换一个端口（见脚本开头的环境变量），这个脚本不会去停别的程序"
  fi
done

# 只按记下的进程号停。
pids=()
cleanup() {
  local pid
  for pid in ${pids[@]+"${pids[@]}"}; do
    kill "$pid" 2>/dev/null || continue
    for _ in $(seq 1 50); do kill -0 "$pid" 2>/dev/null || break; sleep 0.1; done
    kill -9 "$pid" 2>/dev/null || true
  done
  return 0
}
trap cleanup EXIT
trap 'exit 130' INT TERM

rm -rf "$state"
mkdir -p "$state/logs" "$state/tmp" "$state/args"

# 1. 构建插件，复制成真实目录挂到发行目录的 .dev/plugins 下（.dev/ 不进仓库）。
say "构建 @jx/mcp-apps"
(cd "$root/plugins/mcp-apps" && ./node_modules/.bin/jx-dsh-plugin-build) >"$state/logs/build.log" 2>&1 || die "构建失败，看 ${state}/logs/build.log"
rm -rf "$mount"
mkdir -p "$mount"
cp -R "$root/plugins/mcp-apps/package.json" "$root/plugins/mcp-apps/lib" "$root/plugins/mcp-apps/locale" "$root/plugins/mcp-apps/cordis.patch.yml" "$mount/"

# 2. 假模型用的参数文件：create_view 的 elements 是一段 JSON 文本。
node -e '
const fs = require("node:fs")
const elements = JSON.stringify(JSON.parse(fs.readFileSync(process.argv[1], "utf8")))
fs.writeFileSync(process.argv[2], JSON.stringify({ elements }))
' "$root/examples/plugins/excalidraw/skills/excalidraw-diagram/references/layered-architecture.json" "$state/args/order-architecture.json"

# 3. 后台起 Excalidraw（限制在回环地址）和假模型（入参每 32 个字节一块、每块隔 120 毫秒，整轮十几秒，看得到画的过程）。
loopback='data:text/javascript,import net from "node:net";const listen=net.Server.prototype.listen;net.Server.prototype.listen=function(...a){if(typeof a[0]==="number"&&(a.length===1||typeof a[1]==="function"))a.splice(1,0,"127.0.0.1");return listen.apply(this,a)}'
(cd "$excalidraw_dir" && PORT="$excalidraw_port" TMPDIR="$state/tmp" exec node --import "$loopback" dist/index.js) >"$state/logs/excalidraw.log" 2>&1 &
pids+=("$!")
say "已启动 Excalidraw（进程 ${!}）"
MOCK_MODEL_PORT="$model_port" MOCK_MODEL_LOG="$state/logs/model-requests.jsonl" MOCK_MODEL_ARGS_DIR="$state/args" \
  MOCK_MODEL_ARG_CHUNK_SIZE=32 MOCK_MODEL_ARG_CHUNK_DELAY_MS=120 \
  node "$root/tools/mock-model/server.mjs" >"$state/logs/mock-model.log" 2>&1 &
pids+=("$!")
say "已启动假模型（进程 ${!}）"
for _ in $(seq 1 150); do
  node -e "require('node:net').connect(Number(process.argv[1]), '127.0.0.1').on('connect', () => process.exit(0)).on('error', () => process.exit(1))" "$excalidraw_port" && break
  sleep 0.2
done

# 4. 导入：服务交给 @jx/mcp-apps 登记，只放开 esm.sh，界面调不动 export_to_excalidraw（它会把图传到 excalidraw.com）。
node "$root/tools/plugin-import/import.mjs" --out "$state/import" \
  --url "excalidraw=http://127.0.0.1:${excalidraw_port}/mcp" \
  --mcp-apps "$mount" --allow-domain https://esm.sh --deny-app-tool excalidraw=export_to_excalidraw \
  "$root/examples/plugins/excalidraw"

cat >&2 <<EOF

demo-mcp-app: DSH 起来以后用普通浏览器打开它打印的 http://127.0.0.1:${web_port}/?token=… ，在输入框里发：
（有的桌面应用自带的浏览器面板不让子框加载，在那里面看不到界面。）

    MOCK_CALL mcp__excalidraw__create_view @order-architecture

demo-mcp-app: 右栏的「界面」页签会自动打开（窗口宽于 768px），这一轮折叠以后图还在右栏；点「已完成，用时 N 秒」
「已调用工具」能展开对话里那一条。刷新页面再从侧栏打开会话也还在。Ctrl+C 退出。

EOF

# 5. DSH：输出直接打到这个终端，脚本守着它；Ctrl+C 或脚本被停时按进程号把它和上面两个一起停掉。
JX_WEB_PORT="$web_port" JX_MODEL_BASE_URL="http://127.0.0.1:${model_port}/v1" \
  DSH_HOME="$state/home" DSH_AGENTS_HOME="$state/agents-home" JX_WORKSPACE="$state/workspace" \
  JX_EXTRA_PATCHES="$state/import/plugin-import.patch.yml" TMPDIR="$state/tmp" \
  "$root/apps/web/start.sh" &
dsh_pid=$!
pids+=("$dsh_pid")
say "已启动 DSH（进程 ${dsh_pid}）"
wait "$dsh_pid"
