#!/usr/bin/env bash
# 插件开发用的本机工作区：构建插件，装进一个本机 DSH 实例的配置档，经发行目录的启动器起来，打印访问地址。
#
# 用法（在仓库根目录）：
#   pnpm run dev:plugin                          起来，装上 examples/hello-plugin
#   pnpm run dev:plugin -- plugins/<名字> ...     换成别的插件目录，可以给多个
#   pnpm run dev:plugin:stop                     停
#   bash tools/plugin-dev/workspace.sh status    看在不在跑，再打印一次访问地址
#
# start 做的事：
#   1. 查前提：Node 24.9 以上、pnpm、发行目录和根工作区都装好了依赖、两个端口空着。
#   2. 构建每个插件（在插件目录里 pnpm run build）。
#   3. 用 dsh plugin --profile web add <插件目录> 把插件装进状态目录里的 web 配置档：DSH 记成链接，
#      自动套用插件自带的 cordis.patch.yml。这是 DSH 给开发时用的装法，插件出现在「插件」页里、可以关掉；
#      改了浏览器一半，重新构建以后 DSH 自己换上新的。以前装过、这次没点名的链接一并拿掉。
#      dsh plugin 只在配置档目录里跑 pnpm，不启动 DSH；启动器不转发这个子命令，所以这里直接调，状态目录照样显式给。
#   4. 在后台起本机假模型（tools/mock-model），再经 distribution/bin/jx-dsh 在后台起 Web 端。
#   5. 等 DSH 打出访问地址，打印出来。
#
# 状态都在 .dev/plugin-dev/ 下（仓库忽略 .dev/）：DSH_HOME、DSH_AGENTS_HOME、默认工作区、日志、进程号。
# DSH_HOME、DSH_AGENTS_HOME 和默认工作区的上级目录（JX_DOCUMENTS_DIR）一律由本脚本指定，不用外面传进来的值，
# 不会落到这台机器上用户自己的 ~/.dsh、~/.agents 和默认工作区。
# 重来一遍：先停，再删掉 .dev/plugin-dev。
#
# 环境变量：
#   JX_PLUGIN_DEV_PORT        Web 端的端口，默认 3280
#   JX_PLUGIN_DEV_MODEL_PORT  假模型的端口，默认 3290
#   JX_PLUGIN_DEV_STATE       状态目录，默认 <仓库>/.dev/plugin-dev
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
root="$(cd "$here/../.." && pwd)"
dist_dir="$root/distribution"
dsh_bin="$dist_dir/node_modules/.bin/dsh"
launcher="$dist_dir/bin/jx-dsh"
mock_server="$root/tools/mock-model/server.mjs"
state_dir="${JX_PLUGIN_DEV_STATE:-$root/.dev/plugin-dev}"
web_port="${JX_PLUGIN_DEV_PORT:-3280}"
model_port="${JX_PLUGIN_DEV_MODEL_PORT:-3290}"
profile="web"
default_plugin="examples/hello-plugin"

say() { printf 'plugin-dev: %s\n' "$*" >&2; }
die() { say "$*"; exit 1; }

# 状态目录下的几处。stop、status 也用，所以不在这里建目录；目录已经有了就换成绝对路径。
set_paths() {
  if [ -d "$state_dir" ]; then state_dir="$(cd "$state_dir" && pwd)"; fi
  run_dir="$state_dir/run"
  log_dir="$state_dir/logs"
  dsh_pid_file="$run_dir/dsh.pid"
  mock_pid_file="$run_dir/mock-model.pid"
  dsh_log="$log_dir/dsh.log"
}

# 进程号文件里记的进程还在、而且确实是我们起的那个，就打印进程号。
# $1 进程号文件；其余参数：命令行里应该出现的路径，有一个对得上就算。
our_pid() {
  local pid_file="$1" pid command pattern
  shift
  [ -f "$pid_file" ] || return 1
  pid="$(cat "$pid_file")"
  case "$pid" in '' | *[!0-9]*) return 1 ;; esac
  command="$(ps -ww -p "$pid" -o command= 2>/dev/null || true)"
  for pattern in "$@"; do
    case "$command" in *"$pattern"*) printf '%s\n' "$pid"; return 0 ;; esac
  done
  return 1
}

dsh_pid() { our_pid "$dsh_pid_file" "$launcher" "$dsh_bin"; }
mock_pid() { our_pid "$mock_pid_file" "$mock_server"; }

# DSH 打出来的访问地址（带一次性的令牌）。
dsh_url() {
  [ -f "$dsh_log" ] || return 0
  sed -n 's/^dsh web: \(http[^[:space:]]*\).*/\1/p' "$dsh_log" | head -n 1
}

# 按记下的进程号停一个进程：先核对命令行，再发 TERM，最多等 15 秒，还不退才强制结束。
# $1 名字；$2 进程号文件；其余参数同 our_pid。
stop_one() {
  local name="$1" pid_file="$2" pid
  shift 2
  [ -f "$pid_file" ] || return 0
  if ! pid="$(our_pid "$pid_file" "$@")"; then
    say "不在运行了：${name}。"
    rm -f "$pid_file"
    return 0
  fi
  kill -TERM "$pid" 2>/dev/null || true
  for _ in $(seq 1 30); do
    ps -p "$pid" >/dev/null 2>&1 || break
    sleep 0.5
  done
  if ps -p "$pid" >/dev/null 2>&1; then
    say "${name}（进程 ${pid}）15 秒内没有退出，强制结束。"
    kill -KILL "$pid" 2>/dev/null || true
  fi
  rm -f "$pid_file"
  say "已停下：${name}（进程 ${pid}）。"
}

# 端口空着就返回 0。
port_free() {
  node -e '
    const server = require("node:net").createServer()
    server.once("error", () => process.exit(1))
    server.listen(Number(process.argv[1]), "127.0.0.1", () => server.close(() => process.exit(0)))
  ' "$1"
}

# 不许把状态放进家目录本身、用户自己的 DSH 状态目录或默认工作区里。比较时不分大小写：
# macOS 的磁盘默认不分大小写，~/documents 就是 ~/Documents。
guard_state_dir() {
  local home_lc dir_lc
  home_lc="$(printf '%s' "$HOME" | tr '[:upper:]' '[:lower:]')"
  dir_lc="$(printf '%s' "$state_dir" | tr '[:upper:]' '[:lower:]')"
  case "$dir_lc" in
    "$home_lc" | "$home_lc/" | "$home_lc/.dsh" | "$home_lc/.dsh/"* | "$home_lc/.agents" | "$home_lc/.agents/"* \
    | "$home_lc/documents" | "$home_lc/documents/" | "$home_lc/documents/deepseek-harness" | "$home_lc/documents/deepseek-harness/"*)
      die "拒绝把状态目录放在 ${state_dir}：那里是家目录或这台机器上用户自己的 DSH 状态。换一个 JX_PLUGIN_DEV_STATE。" ;;
  esac
}

# 插件目录：先按当前目录找，再按仓库根目录找；要有 package.json，里面要有 dsh.bundle。打印绝对路径。
resolve_plugin() {
  local arg="$1" dir
  if [ -d "$arg" ]; then dir="$(cd "$arg" && pwd)"
  elif [ -d "$root/$arg" ]; then dir="$(cd "$root/$arg" && pwd)"
  else die "找不到插件目录 ${arg}。"
  fi
  [ -f "$dir/package.json" ] || die "${dir} 里没有 package.json。"
  node -e '
    const manifest = require(process.argv[1])
    process.exit(typeof manifest.name === "string" && manifest.dsh?.bundle?.patch ? 0 : 1)
  ' "$dir/package.json" || die "${dir}/package.json 里没有 name 或 dsh.bundle.patch，不是能装进 DSH 的插件包。"
  [ -d "$dir/node_modules" ] || die "${dir} 还没装依赖。先在仓库根目录跑：pnpm install"
  printf '%s\n' "$dir"
}

package_name() {
  node -p 'require(process.argv[1]).name' "$1/package.json"
}

cmd_start() {
  local plugin_dirs=() names=() arg dir name mock dsh url stale

  # pnpm run 会把参数前面的 -- 原样传进来，跳过它。
  for arg in "$@"; do
    [ "$arg" = "--" ] && continue
    dir="$(resolve_plugin "$arg")" || exit 1
    plugin_dirs+=("$dir")
  done
  if [ "${#plugin_dirs[@]}" -eq 0 ]; then
    dir="$(resolve_plugin "$default_plugin")" || exit 1
    plugin_dirs+=("$dir")
  fi

  # --- 前提 ---------------------------------------------------------------------------------
  command -v node >/dev/null 2>&1 || die "找不到 node。先装 Node 24.9 或更新的版本。"
  node -e 'const [major, minor] = process.versions.node.split(".").map(Number); process.exit(major > 24 || (major === 24 && minor >= 9) ? 0 : 1)' \
    || die "Node 是 $(node --version)，DSH 要 24.9 或更新的版本。"
  command -v pnpm >/dev/null 2>&1 || die "找不到 pnpm。构建插件和往配置档里装插件都要用它。"
  [ -x "$dsh_bin" ] || die "发行目录还没装依赖。在仓库根目录跑：(cd distribution && npm ci --ignore-scripts)"

  # 先在不碰磁盘的情况下换成绝对路径查一次，免得在不该建目录的地方建了目录；建好以后再按真实路径查一次。
  state_dir="$(node -p 'require("node:path").resolve(process.argv[1])' "$state_dir")"
  guard_state_dir
  mkdir -p "$state_dir"
  set_paths
  guard_state_dir
  mkdir -p "$run_dir" "$log_dir" "$state_dir/home" "$state_dir/agents-home" "$state_dir/documents" "$state_dir/workspace"

  if dsh="$(dsh_pid)"; then
    say "已经在运行（DSH 进程 ${dsh}）。要重新起，先停：pnpm run dev:plugin:stop"
    exit 1
  fi
  # 上次没停干净：假模型还在就先停掉，记录没了的进程号文件删掉。
  stop_one "假模型" "$mock_pid_file" "$mock_server"
  rm -f "$dsh_pid_file"

  port_free "$web_port" || die "端口 ${web_port} 已经被占用。换一个：JX_PLUGIN_DEV_PORT=<端口> pnpm run dev:plugin"
  port_free "$model_port" || die "端口 ${model_port} 已经被占用。换一个：JX_PLUGIN_DEV_MODEL_PORT=<端口> pnpm run dev:plugin"

  # --- 构建 ---------------------------------------------------------------------------------
  : >"$log_dir/build.log"
  for dir in "${plugin_dirs[@]}"; do
    name="$(package_name "$dir")"
    names+=("$name")
    say "构建 ${name} …"
    if ! (cd "$dir" && pnpm run build) >>"$log_dir/build.log" 2>&1; then
      tail -n 30 "$log_dir/build.log" >&2
      die "${name} 构建失败，完整输出在 ${log_dir}/build.log"
    fi
  done

  # --- 装进配置档 -----------------------------------------------------------------------------
  export DSH_HOME="$state_dir/home"
  export DSH_AGENTS_HOME="$state_dir/agents-home"
  export JX_DOCUMENTS_DIR="$state_dir/documents"
  export JX_DISTRIBUTION_DIR="$dist_dir"
  # 插件是本机目录、记成链接，pnpm 不用下载东西。npm 源指到本机不监听的端口（和启动器一样），也不查更新。
  # pnpm 11 只认 pnpm_config_ 开头的环境变量，npm_config_ 开头的留给更早的版本。
  export pnpm_config_registry="http://127.0.0.1:9/"
  export npm_config_registry="http://127.0.0.1:9/"
  export pnpm_config_update_notifier=false
  export npm_config_update_notifier=false
  export NO_UPDATE_NOTIFIER=1

  : >"$log_dir/plugin-install.log"
  stale="$(node -e '
    const { existsSync, readFileSync } = require("node:fs")
    const [manifest, ...keep] = process.argv.slice(1)
    if (!existsSync(manifest)) process.exit(0)
    const dependencies = JSON.parse(readFileSync(manifest, "utf8")).dependencies ?? {}
    for (const [name, spec] of Object.entries(dependencies)) {
      if (String(spec).startsWith("link:") && !keep.includes(name)) console.log(name)
    }
  ' "$DSH_HOME/profiles/$profile/package.json" "${names[@]}")"
  for name in $stale; do
    say "从配置档里拿掉这次没点名的 ${name}"
    "$dsh_bin" plugin --profile "$profile" remove "$name" >>"$log_dir/plugin-install.log" 2>&1 \
      || { tail -n 30 "$log_dir/plugin-install.log" >&2; die "拿掉 ${name} 失败，完整输出在 ${log_dir}/plugin-install.log"; }
  done
  for dir in "${plugin_dirs[@]}"; do
    say "装进配置档：${dir}"
    "$dsh_bin" plugin --profile "$profile" add "$dir" >>"$log_dir/plugin-install.log" 2>&1 \
      || { tail -n 30 "$log_dir/plugin-install.log" >&2; die "装插件失败，完整输出在 ${log_dir}/plugin-install.log"; }
  done

  # --- 假模型 ---------------------------------------------------------------------------------
  # 后台起的进程在非交互的 shell 里本来就不理会 Ctrl+C；nohup 再让它不随终端关闭而退出。
  MOCK_MODEL_HOST=127.0.0.1 MOCK_MODEL_PORT="$model_port" MOCK_MODEL_LOG="$log_dir/mock-model-requests.jsonl" \
    nohup node "$mock_server" >>"$log_dir/mock-model.log" 2>&1 &
  mock=$!
  printf '%s\n' "$mock" >"$mock_pid_file"
  for _ in $(seq 1 50); do
    curl -fsS --noproxy "*" --max-time 1 "http://127.0.0.1:${model_port}/healthz" >/dev/null 2>&1 && break
    sleep 0.1
  done
  curl -fsS --noproxy "*" --max-time 1 "http://127.0.0.1:${model_port}/healthz" >/dev/null 2>&1 \
    || { stop_one "假模型" "$mock_pid_file" "$mock_server"; die "假模型没起来，日志在 ${log_dir}/mock-model.log"; }
  say "假模型已启动：127.0.0.1:${model_port}（进程 ${mock}）"

  # 演示用的文件：在对话里写「请读文件 jiangxin-demo.txt」，假模型会让 DSH 去读它。和 apps/web/dev.sh 一样。
  local default_workspace="$JX_DOCUMENTS_DIR/deepseek-harness/default-workspace"
  mkdir -p "$default_workspace"
  if [ ! -f "$default_workspace/jiangxin-demo.txt" ]; then
    printf '%s\n' '匠心工业智能体平台演示：这是给假模型演示工具调用用的文件。' >"$default_workspace/jiangxin-demo.txt"
  fi

  # --- DSH ------------------------------------------------------------------------------------
  say "启动 DSH，要等几秒…"
  : >"$dsh_log"
  (
    cd "$state_dir/workspace"
    export JX_MODEL_BASE_URL="http://127.0.0.1:${model_port}/v1"
    # 假模型不校验密钥，但 DSH 的 OpenAI 兼容实现要求有一个；这个值不是秘密。
    export JX_MODEL_API_KEY="jx-local-mock-key-not-a-secret"
    exec nohup "$launcher" --profile "$profile" --host 127.0.0.1 --port "$web_port" --no-open >>"$dsh_log" 2>&1
  ) &
  dsh=$!
  printf '%s\n' "$dsh" >"$dsh_pid_file"

  url=""
  for _ in $(seq 1 180); do
    url="$(dsh_url)"
    [ -n "$url" ] && break
    ps -p "$dsh" >/dev/null 2>&1 || break
    sleep 0.5
  done
  if [ -z "$url" ]; then
    tail -n 30 "$dsh_log" >&2
    stop_one "DSH" "$dsh_pid_file" "$launcher" "$dsh_bin"
    stop_one "假模型" "$mock_pid_file" "$mock_server"
    die "DSH 没有起来，完整输出在 ${dsh_log}"
  fi
  # DSH 打出地址时插件已经装载完。插件装载失败、版本对不上都不会让 DSH 起不来，只在输出里留几行字
  # （「entry did not activate」后面跟着出错的插件和错误）。把这几行摘出来，免得没人看见。
  local problems
  problems="$(awk '/did not activate|skipping profile bundle|disabling profile plugin row|ERR_MODULE_NOT_FOUND/ { show = 1 } /^dsh web: / { show = 0 } show' "$dsh_log" | head -n 20)"
  if [ -n "$problems" ]; then
    printf '%s\n' "$problems" >&2
    say "上面几行说有插件没装载上，界面里会看不到它。改好以后先停再起。"
  fi

  local entry_hint="侧栏里点插件的入口，打开它的页面。"
  case " ${names[*]} " in
    *" @jx/hello-plugin "*) entry_hint="侧栏里点插件的入口，打开它的页面；示例插件的入口叫「班次交接」。" ;;
  esac
  cat <<EOF

本机工作区起来了（DSH 进程 ${dsh}，假模型进程 ${mock}）。

  打开：${url}
  地址里的令牌是这个进程的访问凭据，不要外传。第一次打开以后浏览器记住登录，之后直接开
  http://127.0.0.1:${web_port}/ 就行；DSH 重启以后令牌会换，再用新打出来的地址。

  装上的插件：${names[*]}
  ${entry_hint}

  改了浏览器一半（src/client/）：在插件目录里 pnpm run build，DSH 自己换上新的；
  正开着的插件页面会关掉，再点一下侧栏入口（刷新也行）。
  改了宿主一半（src/index.ts、src/host/）或 cordis.patch.yml：先停，再起。
  日志：${log_dir}/
  停：pnpm run dev:plugin:stop
EOF
}

cmd_stop() {
  set_paths
  if [ ! -d "$run_dir" ]; then
    say "没有在运行。"
    return 0
  fi
  stop_one "DSH" "$dsh_pid_file" "$launcher" "$dsh_bin"
  stop_one "假模型" "$mock_pid_file" "$mock_server"
}

cmd_status() {
  local dsh mock
  set_paths
  if dsh="$(dsh_pid)"; then
    say "DSH 在运行（进程 ${dsh}）：$(dsh_url)"
  else
    say "DSH 没有在运行。"
  fi
  if mock="$(mock_pid)"; then
    say "假模型在运行（进程 ${mock}）：127.0.0.1:${model_port}"
  else
    say "假模型没有在运行。"
  fi
}

case "${1:-}" in
  start) shift; cmd_start "$@" ;;
  stop) cmd_stop ;;
  status) cmd_status ;;
  *)
    say "用法：workspace.sh start [插件目录...] | stop | status"
    exit 2
    ;;
esac
