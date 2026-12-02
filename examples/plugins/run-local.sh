#!/usr/bin/env bash
# 在本机跑通「技能加远程连接器」这一圈：导入两个样板插件和本机假连接器，起 DSH Web 端，驱动几轮对话并检查。
# 再跑一段 mcp-app：服务改由 @jx/mcp-apps 登记，在对话里（和右栏的「界面」页签里）显示服务带的界面，用无头 Chromium 进到界面框里检查。
# 前提和每一步在做什么，见同目录的 README.md。
#
# 用法：examples/plugins/run-local.sh
# 结果：distribution/.dev/plugin-sample/results/*.json（每个阶段一份），日志在同目录的 logs/。
#
# 可调的环境变量：
#   EXCALIDRAW_MCP_DIR   开源版 Excalidraw MCP 的检出目录，要先构建好（默认仓库根下的 upstream/excalidraw-mcp）
#   EXCALIDRAW_PORT      默认 3001
#   JX_WEB_PORT          DSH Web 端的端口，默认 3181
#   MOCK_MODEL_PORT      假模型的端口，默认 3191
#   MOCK_CONNECTOR_PORT  假连接器的端口，默认 3193
#   JX_CHECK_GITHUB_401  设成 1：再不带令牌请求一次 GitHub 的远程服务，看它回不回 401（要联网）
#   JX_SKIP_MCP_APP      设成 1：不跑 mcp-app 阶段和不出网的那一段（不需要无头 Chromium，也不访问 esm.sh）
#   JX_ONLY_MCP_APP      设成 1：只跑 mcp-app 阶段和不出网的那一段
#   EXCALIDRAW_OFFLINE_DIR  不出网构建的输出目录（默认仓库根下的 upstream/excalidraw-mcp-offline，
#                        由 examples/plugins/excalidraw/offline/build.sh 生成；没有时那一段报「跳过」）
#   JX_SKIP_OFFLINE      设成 1：不跑不出网的那一段
#   JX_ONLY_OFFLINE      设成 1：只跑不出网的那一段
#
# 起的进程都记下进程号，结束时只按记下的进程号停。用的端口被占着时直接退出，不去动别的程序。
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
root="$(cd "$here/../.." && pwd)"
dist="$root/distribution"
state="$dist/.dev/plugin-sample"
excalidraw_dir="${EXCALIDRAW_MCP_DIR:-$root/upstream/excalidraw-mcp}"
offline_dir="${EXCALIDRAW_OFFLINE_DIR:-$root/upstream/excalidraw-mcp-offline}"
excalidraw_port="${EXCALIDRAW_PORT:-3001}"
web_port="${JX_WEB_PORT:-3181}"
model_port="${MOCK_MODEL_PORT:-3191}"
connector_port="${MOCK_CONNECTOR_PORT:-3193}"
model_log="$root/tools/mock-model/.dev/plugin-sample-requests.jsonl"
connector_log="$root/tools/mock-connector/.dev/plugin-sample-requests.jsonl"
logs="$state/logs"
results="$state/results"
import_dir="$state/import"
dsh_home="$state/home"
agents_home="$state/agents-home"
workspace="$state/workspace"
run_classic=1
run_mcp_app=1
run_offline=1
[ "${JX_ONLY_MCP_APP:-}" = "1" ] && run_classic=0
[ "${JX_ONLY_OFFLINE:-}" = "1" ] && run_classic=0 && run_mcp_app=0
[ "${JX_SKIP_MCP_APP:-}" = "1" ] && run_mcp_app=0 && run_offline=0
[ "${JX_SKIP_OFFLINE:-}" = "1" ] && run_offline=0

say() { printf 'run-local: %s\n' "$*" >&2; }
die() { say "$*"; exit 2; }

# --- 前提 ---------------------------------------------------------------------------------------
[ -x "$dist/node_modules/.bin/dsh" ] || die "发行目录还没装依赖：(cd distribution && npm ci --ignore-scripts)"
[ -f "$excalidraw_dir/dist/index.js" ] || die "找不到构建好的开源版 Excalidraw MCP：${excalidraw_dir}/dist/index.js。准备方法见 examples/plugins/README.md"
if [ "$run_mcp_app" = "1" ] || [ "$run_offline" = "1" ]; then
  [ -x "$root/plugins/mcp-apps/node_modules/.bin/jx-dsh-plugin-build" ] \
    || die "mcp-app 阶段要先在仓库根目录 pnpm install（不跑这一段：JX_SKIP_MCP_APP=1）"
fi
for port in "$excalidraw_port" "$web_port" "$model_port" "$connector_port"; do
  if node -e "require('node:net').connect(Number(process.argv[1]), '127.0.0.1').on('connect', () => process.exit(0)).on('error', () => process.exit(1))" "$port"; then
    die "端口 ${port} 已经被占用。换一个端口（见脚本开头的环境变量），这个脚本不会去停别的程序"
  fi
done

# --- 进程：只按记下的进程号停 ----------------------------------------------------------------------
names=()
pids=()
stop_pid() {
  local pid="$1"
  kill "$pid" 2>/dev/null || return 0
  for _ in $(seq 1 50); do kill -0 "$pid" 2>/dev/null || return 0; sleep 0.1; done
  kill -9 "$pid" 2>/dev/null || true
}
cleanup() {
  local i
  for i in "${!pids[@]}"; do
    [ -n "${pids[$i]}" ] && stop_pid "${pids[$i]}"
  done
  # DSH 打印的访问地址带着这个进程的令牌：进程停了以后从日志里抹掉。
  for file in "$logs"/dsh-*.log; do
    [ -f "$file" ] && node -e "const fs=require('fs');const f=process.argv[1];fs.writeFileSync(f,fs.readFileSync(f,'utf8').replace(/token=[A-Za-z0-9_-]+/g,'token=<已隐去>'))" "$file"
  done
  return 0
}
trap cleanup EXIT
trap 'exit 130' INT TERM
started() { names+=("$1"); pids+=("$2"); say "已启动 ${1}（进程 ${2}）"; }
stop_started() { # stop_started <进程号>：停掉这个脚本起的一个进程，并从清单里划掉
  local pid="$1" i
  stop_pid "$pid"
  for i in "${!pids[@]}"; do [ "${pids[$i]}" = "$pid" ] && pids[$i]=""; done
  return 0
}

wait_for() { # wait_for <说明> <秒数> <命令...>
  local what="$1" seconds="$2"
  shift 2
  for _ in $(seq 1 $((seconds * 5))); do
    if "$@" >/dev/null 2>&1; then return 0; fi
    sleep 0.2
  done
  die "等了 ${seconds} 秒，${what} 还没好，看 ${logs}/ 下的日志"
}
http_ok() { node -e "fetch(process.argv[1]).then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))" "$1"; }
tcp_ok() { node -e "require('node:net').connect(Number(process.argv[1]), '127.0.0.1').on('connect', () => process.exit(0)).on('error', () => process.exit(1))" "$1"; }

# --- 准备状态目录 -----------------------------------------------------------------------------------
rm -rf "$state"
mkdir -p "$logs" "$results" "$state/tmp" "$(dirname "$model_log")" "$(dirname "$connector_log")"
: >"$model_log"
: >"$connector_log"

# 假连接器的令牌：每次随机生成，只放在这个脚本的变量里，交给假连接器和凭据替身，不导出给 DSH。
connector_token="$(node -e "process.stdout.write(require('node:crypto').randomBytes(24).toString('base64url'))")"
fingerprint="$(printf '%s' "$connector_token" | node -e "let s='';process.stdin.on('data',(d)=>s+=d).on('end',()=>process.stdout.write('sha256:'+require('node:crypto').createHash('sha256').update(s).digest('hex').slice(0,12)))")"

# --- 起三个服务 -------------------------------------------------------------------------------------
# 开源版 Excalidraw：上游的入口监听所有网卡、没有参数可改；这里用一段预加载代码把它限制在回环地址。
loopback='data:text/javascript,import net from "node:net";const listen=net.Server.prototype.listen;net.Server.prototype.listen=function(...a){if(typeof a[0]==="number"&&(a.length===1||typeof a[1]==="function"))a.splice(1,0,"127.0.0.1");return listen.apply(this,a)}'
(cd "$excalidraw_dir" && PORT="$excalidraw_port" TMPDIR="$state/tmp" exec node --import "$loopback" dist/index.js) >"$logs/excalidraw.log" 2>&1 &
excalidraw_pid=$!
started excalidraw "$excalidraw_pid"
start_connector() { # start_connector <日志名> [环境变量=值...]；令牌放在环境里交给它，不上命令行
  local log="$1"
  shift
  MOCK_CONNECTOR_TOKEN="$connector_token" MOCK_CONNECTOR_PORT="$connector_port" MOCK_CONNECTOR_LOG="$connector_log" \
    env "$@" node "$root/tools/mock-connector/server.mjs" >"$logs/${log}.log" 2>&1 &
  connector_pid=$!
  started "$log" "$connector_pid"
}
start_model() { # start_model <日志名> [环境变量=值...]
  local log="$1"
  shift
  MOCK_MODEL_PORT="$model_port" MOCK_MODEL_LOG="$model_log" MOCK_MODEL_LOG_BODY=1 MOCK_MODEL_CHUNK_DELAY_MS=0 \
    env "$@" node "$root/tools/mock-model/server.mjs" >"$logs/${log}.log" 2>&1 &
  model_pid=$!
  started "$log" "$model_pid"
}
start_connector mock-connector
start_model mock-model
wait_for "Excalidraw" 30 tcp_ok "$excalidraw_port"
wait_for "假连接器" 15 http_ok "http://127.0.0.1:${connector_port}/healthz"
wait_for "假模型" 15 http_ok "http://127.0.0.1:${model_port}/healthz"

statuses=()

# --- 起 DSH -----------------------------------------------------------------------------------------
patch="$import_dir/plugin-import.patch.yml"
dsh_pid=""
dsh_url=""
start_dsh() { # start_dsh <日志名>；用当时的 patch、dsh_home、agents_home、workspace
  local log="$logs/dsh-$1.log"
  # 令牌只走凭据库：同名的环境变量不交给 DSH（凭据库里没有时 DSH 会退到启动环境）。
  env -u JX_MOCK_CONNECTOR_TOKEN -u JX_GITHUB_MCP_TOKEN -u MOCK_CONNECTOR_TOKEN \
    JX_WEB_PORT="$web_port" JX_MODEL_BASE_URL="http://127.0.0.1:${model_port}/v1" \
    DSH_HOME="$dsh_home" DSH_AGENTS_HOME="$agents_home" JX_WORKSPACE="$workspace" \
    JX_EXTRA_PATCHES="$patch" TMPDIR="$state/tmp" \
    "$root/apps/web/start.sh" >"$log" 2>&1 &
  dsh_pid=$!
  started "DSH（${1}）" "$dsh_pid"
  for _ in $(seq 1 600); do
    dsh_url="$(grep -oE "http://127\.0\.0\.1:${web_port}/\?token=[A-Za-z0-9_-]+" "$log" | tail -1 || true)"
    [ -n "$dsh_url" ] && return 0
    kill -0 "$dsh_pid" 2>/dev/null || die "DSH 没起来，看 ${log}"
    sleep 0.2
  done
  die "等了 120 秒 DSH 还没打印访问地址，看 ${log}"
}
stop_dsh() {
  stop_started "$dsh_pid"
  say "已停止 DSH（进程 ${dsh_pid}）"
}
put_credential() { # put_credential <令牌>；令牌经环境变量交给脚本，不上命令行
  JX_PUT_VALUE="$1" node "$root/tools/plugin-import/put-credential.mjs" --home "$dsh_home" --ref JX_MOCK_CONNECTOR_TOKEN --from-env JX_PUT_VALUE
}
unset_credential() {
  node "$root/tools/plugin-import/put-credential.mjs" --home "$dsh_home" --ref JX_MOCK_CONNECTOR_TOKEN --unset
}
connector_lines() { wc -l <"$connector_log" | tr -d ' '; }

# --- 技能加远程连接器（导入器的缺省方式：每个服务一行 dsh-mcp-client）-------------------------------------
run_classic_phases() {
  # 观察：绕开 DSH，直接对 Excalidraw 发 JSON-RPC，比较声明和不声明界面能力两种客户端（记录见 mcp-app-observation.md）。
  if node "$here/probe-mcp-app.mjs" --url "http://127.0.0.1:${excalidraw_port}/mcp" --out "$results/mcp-app-probe.json" >/dev/null; then
    statuses+=("mcp-app-probe=已记录")
  else
    statuses+=("mcp-app-probe=没通过")
  fi

  node "$root/tools/plugin-import/import.mjs" --out "$import_dir" \
    --url "excalidraw=http://127.0.0.1:${excalidraw_port}/mcp" \
    --url "mock-connector=http://127.0.0.1:${connector_port}/mcp" \
    --credential github=JX_GITHUB_MCP_TOKEN \
    --credential mock-connector=JX_MOCK_CONNECTOR_TOKEN \
    "$root/examples/plugins/github" "$root/examples/plugins/excalidraw" "$root/tools/mock-connector/plugin"

  run_check() { # run_check <阶段> [环境变量=值...]
    local phase="$1"
    shift
    if env "$@" RESULTS_DIR="$results" MODEL_LOG="$model_log" CONNECTOR_LOG="$connector_log" EXPECTED_FINGERPRINT="$fingerprint" \
      node "$here/check-local.mjs" "$phase"; then
      statuses+=("${phase}=通过")
    else
      statuses+=("${phase}=没通过")
    fi
  }

  run_check config JX_EXTRA_PATCHES="$patch"

  # 1. 起 DSH 之前把令牌放进凭据库。
  put_credential "$connector_token"
  start_dsh with-credential
  run_check positive JX_DSH_URL="$dsh_url" EXAMPLE_ELEMENTS="$root/examples/plugins/excalidraw/skills/excalidraw-diagram/references/layered-architecture.json"
  stop_dsh

  # 2. 凭据库里没有令牌时重启。
  unset_credential
  start_dsh no-credential
  run_check no-credential JX_DSH_URL="$dsh_url"

  # 3. 运行中放进错的令牌，再换回对的。
  local offset
  offset="$(connector_lines)"
  put_credential "wrong-$(node -e "process.stdout.write(require('node:crypto').randomBytes(8).toString('hex'))")"
  run_check wrong-credential JX_DSH_URL="$dsh_url" CONNECTOR_OFFSET="$offset"
  offset="$(connector_lines)"
  put_credential "$connector_token"
  run_check credential-restored JX_DSH_URL="$dsh_url" CONNECTOR_OFFSET="$offset"
  stop_dsh

  if [ "${JX_CHECK_GITHUB_401:-}" = "1" ]; then run_check github-401; fi
}

# --- MCP 界面（导入器的 --mcp-apps 方式：服务交给 @jx/mcp-apps 登记）------------------------------------
# 前提：仓库根目录 pnpm install 过；Playwright 的浏览器缓存里有无头 Chromium；main 步骤能访问 https://esm.sh。
mcp_state="$state/mcp-app"
mount="$dist/.dev/plugins/mcp-apps"
elements="$root/examples/plugins/excalidraw/skills/excalidraw-diagram/references/layered-architecture.json"
mcp_ok=1
mcp_prepared="" # 空：还没准备；ok：准备好了；别的：没准备成

run_mcp_check() { # run_mcp_check <步骤> [环境变量=值...]；结果记进 statuses，mcp_ok 记这一步过没过
  local step="$1"
  shift
  if env "$@" RESULTS_DIR="$results" MODEL_LOG="$model_log" CONNECTOR_LOG="$connector_log" \
    STATE_FILE="$mcp_state/check-state.json" EXAMPLE_ELEMENTS="$elements" \
    node "$here/check-mcp-app.mjs" "$step"; then
    statuses+=("mcp-app-${step}=通过")
    mcp_ok=1
  else
    statuses+=("mcp-app-${step}=没通过")
    mcp_ok=0
  fi
}

# 两个阶段共用的准备（只做一次）：起得来无头 Chromium、构建并挂上 @jx/mcp-apps、假连接器和假模型换成界面用的设置。
prepare_mcp_apps() {
  if [ -n "$mcp_prepared" ]; then [ "$mcp_prepared" = "ok" ]; return; fi
  mkdir -p "$mcp_state"
  run_mcp_check preflight
  if [ "$mcp_ok" != "1" ]; then
    mcp_prepared="无头 Chromium 起不来，见 ${results}/mcp-app-preflight.json"
    statuses+=("mcp-app=没跑（${mcp_prepared}）")
    return 1
  fi

  # 1. 构建插件，复制成真实目录挂到发行目录的 .dev/plugins 下（DSH 的客户端模块登记表从这里找得到它）。
  #    .dev/ 不进仓库；发行目录的清单、锁文件、vendor 都不动。
  say "构建 @jx/mcp-apps"
  if ! (cd "$root/plugins/mcp-apps" && ./node_modules/.bin/jx-dsh-plugin-build) >"$logs/mcp-apps-build.log" 2>&1; then
    mcp_prepared="构建失败，看 ${logs}/mcp-apps-build.log"
    statuses+=("mcp-app=没跑（${mcp_prepared}）")
    return 1
  fi
  rm -rf "$mount"
  mkdir -p "$mount"
  cp -R "$root/plugins/mcp-apps/package.json" "$root/plugins/mcp-apps/lib" "$root/plugins/mcp-apps/locale" "$root/plugins/mcp-apps/cordis.patch.yml" "$mount/"

  # 2. 假连接器挂上界面夹具、假模型把入参分块写得慢一些（界面能看到部分入参），各自重启：只停这个脚本起的那个进程。
  stop_started "$connector_pid"
  stop_started "$model_pid"
  start_connector mock-connector-mcp-app MOCK_CONNECTOR_APP_FIXTURE=1
  start_model mock-model-mcp-app MOCK_MODEL_ARG_CHUNK_SIZE=64 MOCK_MODEL_ARG_CHUNK_DELAY_MS=25
  wait_for "假连接器" 15 http_ok "http://127.0.0.1:${connector_port}/healthz"
  wait_for "假模型" 15 http_ok "http://127.0.0.1:${model_port}/healthz"
  mcp_prepared=ok
}

# 导入器生成的补丁里给 @jx/mcp-apps 那一行加上右栏页签的设置（导入器不管这一项）。
# 查对话里那一条的几步都关掉自动打开：右栏再起一个实例的话，夹具调工具的次数、取字体的次数都会翻倍，和这几步记的数对不上。
# 右栏另有 panel 那一步，用缺省配置（自动打开）。
set_panel_auto_open() { # set_panel_auto_open <补丁> <true|false>
  JX_PATCH_FILE="$1" JX_AUTO_OPEN="$2" node -e '
const fs = require("node:fs")
const file = process.env.JX_PATCH_FILE
const lines = fs.readFileSync(file, "utf8").split("\n")
const row = lines.indexOf("    - id: imported-mcp-apps")
const config = row < 0 ? -1 : lines.indexOf("      config:", row)
if (config < 0) {
  console.error("run-local: 补丁里找不到 imported-mcp-apps 那一行的 config：" + file)
  process.exit(1)
}
lines.splice(config + 1, 0, "        panel:", "          autoOpen: " + process.env.JX_AUTO_OPEN)
fs.writeFileSync(file, lines.join("\n"))
'
}

run_mcp_app_phase() {
  import_mcp_apps() { # import_mcp_apps <输出目录> [额外参数...]
    local out="$1"
    shift
    node "$root/tools/plugin-import/import.mjs" --out "$out" \
      --url "excalidraw=http://127.0.0.1:${excalidraw_port}/mcp" \
      --url "mock-connector=http://127.0.0.1:${connector_port}/mcp" \
      --credential mock-connector=JX_MOCK_CONNECTOR_TOKEN \
      --mcp-apps "$mount" \
      --deny-app-tool excalidraw=export_to_excalidraw \
      --deny-app-tool mock-connector=fixture_denied \
      --allow-app-tool mock-connector=echo \
      "$@" "$root/examples/plugins/excalidraw" "$root/tools/mock-connector/plugin"
  }

  prepare_mcp_apps || return 0

  # 3. 导入：服务写进 @jx/mcp-apps 那一行，只放开 esm.sh，两个禁止名单，点名放行假连接器没声明 visibility 的 echo；
  #    关掉右栏页签的自动打开（main 顺带查「关掉时不自动开」）。
  if ! import_mcp_apps "$mcp_state/import" --allow-domain https://esm.sh || ! set_panel_auto_open "$mcp_state/import/plugin-import.patch.yml" false; then
    statuses+=("mcp-app=没跑（导入失败）")
    return 0
  fi
  run_mcp_check config JX_EXTRA_PATCHES="$mcp_state/import/plugin-import.patch.yml"

  # 4. 新的状态目录，起 DSH：当场、导航、强行调用、禁止名单、刷新后的历史。
  patch="$mcp_state/import/plugin-import.patch.yml"
  dsh_home="$mcp_state/home"
  agents_home="$mcp_state/agents-home"
  workspace="$mcp_state/workspace"
  put_credential "$connector_token"
  start_dsh mcp-app
  run_mcp_check main JX_DSH_URL="$dsh_url" DSH_LOG="$logs/dsh-mcp-app.log"
  stop_dsh

  # 5. 重启 DSH：历史回放只有文字结果；运行中删掉令牌、再放回去；最后量一次计时（和不出网的构建对比用）。
  start_dsh mcp-app-restart
  run_mcp_check restart JX_DSH_URL="$dsh_url"
  unset_credential
  run_mcp_check waiting-credentials JX_DSH_URL="$dsh_url"
  put_credential "$connector_token"
  run_mcp_check credentials-restored JX_DSH_URL="$dsh_url"
  run_mcp_check timing JX_DSH_URL="$dsh_url"
  stop_dsh

  # 6. 允许名单为空：重新导入（不带 --allow-domain），重启 DSH。
  if ! import_mcp_apps "$mcp_state/import-empty-allowlist" || ! set_panel_auto_open "$mcp_state/import-empty-allowlist/plugin-import.patch.yml" false; then
    statuses+=("mcp-app-empty-allowlist=没跑（导入失败）")
    return 0
  fi
  patch="$mcp_state/import-empty-allowlist/plugin-import.patch.yml"
  start_dsh mcp-app-empty-allowlist
  run_mcp_check empty-allowlist JX_DSH_URL="$dsh_url"
  stop_dsh

  # 7. 右栏的「界面」页签：重新导入（缺省配置，自动打开），新的状态目录，起 DSH。
  if ! import_mcp_apps "$mcp_state/import-panel" --allow-domain https://esm.sh; then
    statuses+=("mcp-app-panel=没跑（导入失败）")
    return 0
  fi
  patch="$mcp_state/import-panel/plugin-import.patch.yml"
  dsh_home="$mcp_state/panel-home"
  agents_home="$mcp_state/panel-agents-home"
  workspace="$mcp_state/panel-workspace"
  put_credential "$connector_token"
  start_dsh mcp-app-panel
  run_mcp_check panel JX_DSH_URL="$dsh_url" DSH_LOG="$logs/dsh-mcp-app-panel.log"
  stop_dsh
}

# --- 不出网的构建（examples/plugins/excalidraw/offline/）：连接器换成那一份，同一个端口 ------------------------------
# 前提：跑过 examples/plugins/excalidraw/offline/build.sh，构建记录里的补丁摘要和现在的补丁一致；没准备好时这一段报「跳过」。
offline_ready() { # 构建在不在、是不是用现在的补丁打的；不是的话原因写进 offline_reason
  local record="$offline_dir/dist/jx-offline.json"
  local build_hint="先跑 examples/plugins/excalidraw/offline/build.sh"
  if [ ! -f "$record" ] || [ ! -f "$offline_dir/dist/index.js" ] || [ ! -f "$offline_dir/dist/mcp-app.html" ] || [ ! -d "$offline_dir/dist/fonts" ]; then
    offline_reason="没有不出网的构建：${build_hint}"
    return 1
  fi
  if ! node -e '
const { createHash } = require("node:crypto")
const { readFileSync } = require("node:fs")
const record = JSON.parse(readFileSync(process.argv[1], "utf8"))
const now = createHash("sha256").update(readFileSync(process.argv[2])).digest("hex")
process.exit(record.patchSha256 === now ? 0 : 1)
' "$record" "$here/excalidraw/offline/excalidraw-mcp-v0.3.2.patch"; then
    offline_reason="不出网的构建是用旧的补丁打的：重新跑 examples/plugins/excalidraw/offline/build.sh"
    return 1
  fi
}

run_offline_phase() {
  local offline_state="$state/offline"
  local public_url="http://127.0.0.1:${excalidraw_port}"
  offline_reason=""
  if ! offline_ready; then
    statuses+=("mcp-app-offline=跳过（${offline_reason}）")
    return 0
  fi
  prepare_mcp_apps || return 0
  mkdir -p "$offline_state"

  # 1. 连接器换成不出网的那一份：同一个端口，对外地址就是本机回环地址（字体也从这里取）。
  stop_started "$excalidraw_pid"
  (cd "$offline_dir" && PORT="$excalidraw_port" EXCALIDRAW_PUBLIC_URL="$public_url" TMPDIR="$state/tmp" exec node --import "$loopback" dist/index.js) >"$logs/excalidraw-offline.log" 2>&1 &
  excalidraw_pid=$!
  started excalidraw-offline "$excalidraw_pid"
  wait_for "不出网的 Excalidraw" 30 tcp_ok "$excalidraw_port"
  local offline_env=(OFFLINE_DIR="$offline_dir" EXCALIDRAW_MCP_DIR="$excalidraw_dir" EXCALIDRAW_URL="$public_url" EXCALIDRAW_PUBLIC_URL="$public_url")
  run_mcp_check offline-artifact "${offline_env[@]}"
  # 编辑器（全屏）：@jx/mcp-apps 只有行内显示，用不经过 DSH 的最小宿主看编辑器挂不挂得上、中文手写体怎么取。
  run_mcp_check offline-editor "${offline_env[@]}"

  import_offline() { # import_offline <输出目录> [额外参数...]：只导入 Excalidraw 的样板插件，不写禁止名单，关掉右栏页签的自动打开
    local out="$1"
    shift
    node "$root/tools/plugin-import/import.mjs" --out "$out" --url "excalidraw=${public_url}/mcp" --mcp-apps "$mount" \
      "$@" "$root/examples/plugins/excalidraw" >"$logs/offline-import-$(basename "$out").log" 2>&1 \
      && set_panel_auto_open "$out/plugin-import.patch.yml" false
  }
  dsh_home="$offline_state/home"
  agents_home="$offline_state/agents-home"
  workspace="$offline_state/workspace"

  # 2. 允许名单为空：图照样画，字体取不到。
  if import_offline "$offline_state/import-empty"; then
    patch="$offline_state/import-empty/plugin-import.patch.yml"
    start_dsh offline-empty
    run_mcp_check offline-empty-allowlist JX_DSH_URL="$dsh_url" "${offline_env[@]}"
    stop_dsh
  else
    statuses+=("mcp-app-offline-empty-allowlist=没跑（导入失败，看 ${logs}/offline-import-import-empty.log）")
  fi

  # 3. 名单里只有连接器自己的地址：字体从连接器取。
  if import_offline "$offline_state/import-connector" --allow-domain "$public_url"; then
    patch="$offline_state/import-connector/plugin-import.patch.yml"
    start_dsh offline-connector
    run_mcp_check offline-connector-allowlist JX_DSH_URL="$dsh_url" "${offline_env[@]}"
    stop_dsh
  else
    statuses+=("mcp-app-offline-connector-allowlist=没跑（导入失败，看 ${logs}/offline-import-import-connector.log）")
  fi
}

if [ "$run_classic" = "1" ]; then run_classic_phases; fi
if [ "$run_mcp_app" = "1" ]; then run_mcp_app_phase; fi
if [ "$run_offline" = "1" ]; then run_offline_phase; fi

# --- 令牌没有落盘 -------------------------------------------------------------------------------------
# 假连接器的令牌只该在凭据库（.credentials.yaml）里：状态目录、日志、结果里都找不到它。值经环境变量交给检查脚本。
leaked="$(JX_SCAN_VALUE="$connector_token" node -e '
const fs = require("node:fs")
const path = require("node:path")
const value = process.env.JX_SCAN_VALUE
const hits = []
const walk = (file) => {
  let info
  try { info = fs.lstatSync(file) } catch { return }
  if (info.isDirectory()) { for (const name of fs.readdirSync(file)) walk(path.join(file, name)); return }
  if (!info.isFile() || path.basename(file) === ".credentials.yaml" || info.size > 256 * 1024 * 1024) return
  try { if (fs.readFileSync(file).includes(value)) hits.push(file) } catch {}
}
for (const file of process.argv.slice(1)) walk(file)
process.stdout.write(hits.join("、"))
' "$state" "$model_log" "$connector_log")"
if [ -z "$leaked" ]; then statuses+=("token-scan=通过"); else statuses+=("token-scan=没通过（${leaked}）"); fi

say "结果：${results}/"
say "日志：${logs}/、${model_log}、${connector_log}"
failed=0
for entry in ${statuses[@]+"${statuses[@]}"}; do
  say "  ${entry}"
  case "$entry" in *没通过*|*没跑*) failed=1 ;; esac
done
exit "$failed"
