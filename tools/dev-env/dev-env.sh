#!/usr/bin/env bash
# 本机联调环境：一条命令起整套真的 Kun（平台宿主带同进程的身份服务、启用模型组件，加网关），用本机假模型当模型上游，
# 种好账号、演示工作空间、桌面客户端和开放的模型，让桌面端、管理端和认证页在本机对着真的平台跑。说明见同目录的 README.md。
#
# 用法：tools/dev-env/dev-env.sh <命令>
#   up              起：数据库与缓存（Docker）、构建并运行 Kun 的平台宿主与网关、假模型上游，跑一次性 Job，做种子数据
#   down [--purge]  停：只停自己起的进程（按记下的进程号核对后再停）和自己的容器；--purge 连数据库的卷和状态目录一起删
#   status          看状态：容器、进程、各个端口上的服务；都在运行时退出码为 0
#   env             再打印一遍各端怎么接上来
#
# 兼容 macOS 自带的 bash 3.2：不用关联数组，不在 set -u 下展开空数组；变量后面紧跟中文或全角标点时写 ${名字}。
set -euo pipefail

# 这个脚本写出来的文件（口令、证书、日志、进程记录）只有自己能读；构建产物照原来的 umask。
ORIGINAL_UMASK="$(umask)"
umask 077

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO="$(cd "${HERE}/../.." && pwd)"
case "${1:-}" in
  aspire-*)
    JX_DEVENV_STATE="${JX_DEVENV_STATE:-${HERE}/aspire/.dev}"
    JX_DEVENV_INSTANCE=aspire ;;
esac
STATE="${JX_DEVENV_STATE:-${HERE}/.dev}"
case "${STATE}" in /*) ;; *) STATE="$(pwd)/${STATE}" ;; esac
SECRETS="${STATE}/secrets"
CONFIG="${STATE}/config"
DATA="${STATE}/data"
RUN="${STATE}/run"
LOGS="${STATE}/logs"
PORTS_FILE="${STATE}/ports.env"

# 容器、卷一律以 jx-devenv- 开头，带同一个标签；停和删只认这几个名字。
PREFIX="jx-devenv"
instance="${JX_DEVENV_INSTANCE:-}"
if [ -f "${STATE}/instance" ]; then
  recorded_instance="$(cat "${STATE}/instance")"
  if [ -n "${instance}" ] && [ "${instance}" != "${recorded_instance}" ]; then printf '%s\n' '状态目录属于另一个本机实例' >&2; exit 2; fi
  instance="${recorded_instance}"
elif [ -n "${instance}" ] && [ -f "${PORTS_FILE}" ]; then
  printf '%s\n' '请为独立实例使用新的状态目录' >&2; exit 2
fi
if [ -n "${instance}" ]; then
  case "${instance}" in
    *[!a-z0-9-]*) printf '%s\n' 'JX_DEVENV_INSTANCE 只能用小写字母、数字或短横线' >&2; exit 2 ;;
  esac
  [ -n "${JX_DEVENV_STATE:-}" ] || { printf '%s\n' '独立实例需要指定自己的 JX_DEVENV_STATE' >&2; exit 2; }
  if [ ! -f "${STATE}/instance" ]; then
    case "${1:-}" in
      up|aspire-prepare)
        # AppHost 先锁住目录，再让脚本登记实例。
        allowed_file=""
        [ "${1}" != aspire-prepare ] || allowed_file=".apphost.lock"
        if [ -e "${STATE}" ] && { [ ! -d "${STATE}" ] || [ -n "$(find "${STATE}" -mindepth 1 -maxdepth 1 ! -name "${allowed_file}" -print -quit)" ]; }; then
          printf '%s\n' '独立实例首次启动需要新的空状态目录' >&2
          exit 2
        fi ;;
      *) printf '%s\n' '状态目录未登记这个独立实例' >&2; exit 2 ;;
    esac
  fi
  # 独立验收的控制参数只给本脚本。Docker 的 socket/配置只交给 Docker CLI。
  for option in JX_DEVENV_STATE JX_DEVENV_INSTANCE JX_DEVENV_KUN_ROOT JX_DEVENV_SKIP_BUILD JX_DEVENV_BUILD_PAGES JX_DEVENV_IDENTITY_PORT JX_DEVENV_DOCKER_ENDPOINT JX_DEVENV_DOCKER_CONFIG JX_DEVENV_PG_IMAGE JX_DEVENV_REDIS_IMAGE; do
    export -n "${option}"
  done
  if [ -n "${JX_DEVENV_DOCKER_ENDPOINT:-}" ]; then
    case "${JX_DEVENV_DOCKER_ENDPOINT}" in unix:///*) ;; *) printf '%s\n' '验收只使用本机 Docker socket' >&2; exit 2 ;; esac
    docker() {
      if [ -n "${JX_DEVENV_DOCKER_CONFIG:-}" ]; then
        DOCKER_CONFIG="${JX_DEVENV_DOCKER_CONFIG}" command docker --host "${JX_DEVENV_DOCKER_ENDPOINT}" "$@"
      else
        command docker --host "${JX_DEVENV_DOCKER_ENDPOINT}" "$@"
      fi
    }
  fi
  state_id="$(printf '%s' "${STATE}" | shasum -a 256 | cut -c1-12)"
  PREFIX="${PREFIX}-${instance}-${state_id}"
fi
HOSTED_RUNNER="${JX_DEVENV_HOSTED_RUNNER:-}"
if [ -n "${HOSTED_RUNNER}" ]; then
  [[ "${HOSTED_RUNNER}" =~ ^jx-hosted-[0-9a-f]{16}$ ]] && [ -n "${instance}" ] && [ "$(hostname)" = "${HOSTED_RUNNER}" ] || { echo '托管验收须在本轮独立容器内运行' >&2; exit 2; }
  export -n JX_DEVENV_HOSTED_RUNNER
fi
PG_CONTAINER="${PREFIX}-pg"
REDIS_CONTAINER="${PREFIX}-redis"
PG_VOLUME="${PREFIX}-pgdata"
LABEL="cn.jiangxin.dev-env=1"
PG_IMAGE="${JX_DEVENV_PG_IMAGE:-postgres:16-alpine}"
REDIS_IMAGE="${JX_DEVENV_REDIS_IMAGE:-redis:7-alpine}"
PG_ADMIN="jx_admin"
PG_DATABASE="jiangxin"

# 数据库角色：照 Kun 平台宿主的部署要求（应用登录、迁移属主、两个平台登录、审计函数属主、网关原生审计的三个角色）。
APP_ROLE="kun_app"
MIGRATOR_ROLE="kun_migrator"
AUTHZ_ROLE="kun_platform_authz"
AUDIT_ROLE="kun_platform_audit"
AUDIT_WRITER_ROLE="kun_audit_writer"
GW_TENANT_ROLE="kun_gateway_audit_tenant"
GW_PLATFORM_ROLE="kun_gateway_audit_platform"
GW_WRITER_ROLE="kun_gateway_audit_writer"

# 身份服务上登记的客户端与受众。受众只是一个标识，不用解析得到；桌面客户端登记的资源必须等于它。
GATEWAY_CLIENT="jiangxin-gateway"
DESKTOP_CLIENT="jiangxin-desktop"
DESKTOP_NAME="匠心工业智能体平台桌面端"
SEED_CLIENT="jx-devenv-seed"
SEED_NAME="本机开发环境的种子脚本"
AUDIENCE="https://gateway.jx-devenv.localhost"
S2S_ISSUER="https://gateway.jx-devenv.localhost/s2s"
OPERATOR_USERNAME="ops"
OPERATOR_DISPLAY="平台运营"
DEMO_ADMIN_USERNAME="demoadmin"
DEMO_ADMIN_DISPLAY="演示管理员"
TENANT_CODE="demo"
TENANT_NAME="演示工作空间"
UPSTREAM_ID="mock"

# 这几个端口留给本机别的东西，挑端口时跳过。
RESERVED_PORTS=" 3180 3182 3186 3187 3190 3192 4384 4385 5090 5179 5443 9222 9229 9230 "

info() { printf '%s\n' "$*"; }
warn() { printf '%s\n' "$*" >&2; }
die() { printf 'dev-env：%s\n' "$*" >&2; exit 1; }
need() { command -v "$1" >/dev/null 2>&1 || die "缺少命令 ${1}（${2}）"; }

main_repo_root() {
  local common_dir
  if command -v git >/dev/null 2>&1; then
    common_dir="$(git -C "${REPO}" rev-parse --path-format=absolute --git-common-dir 2>/dev/null || true)"
    if [ -n "${common_dir}" ] && [ -d "${common_dir}/.." ]; then
      (cd "${common_dir}/.." && pwd)
      return 0
    fi
  fi
}

branch_topic_slug() {
  local branch="$1"
  branch="${branch#refs/heads/}"
  case "${branch}" in
    */*) branch="${branch#*/}" ;;
  esac
  printf '%s' "${branch}" | tr '_' '-'
}

match_kun_worktree() {
  local base_kun="$1" jx_branch jx_slug line wt_path="" wt_branch=""
  command -v git >/dev/null 2>&1 || return 1
  jx_branch="$(git -C "${REPO}" symbolic-ref --quiet --short HEAD 2>/dev/null || true)"
  if [ -z "${jx_branch}" ] || [ "${jx_branch}" = "main" ]; then
    return 1
  fi
  jx_slug="$(branch_topic_slug "${jx_branch}")"
  [ -n "${jx_slug}" ] || return 1
  while IFS= read -r line || [ -n "${line}" ]; do
    case "${line}" in
      "worktree "*)
        wt_path="${line#worktree }"
        wt_branch="" ;;
      "branch "*)
        wt_branch="${line#branch }"
        if [ -n "${wt_path}" ] && [ "$(branch_topic_slug "${wt_branch}")" = "${jx_slug}" ] && [ -f "${wt_path}/Kun.slnx" ]; then
          printf '%s\n' "${wt_path}"
          return 0
        fi ;;
      "")
        wt_path=""
        wt_branch="" ;;
    esac
  done <<EOF
$(git -C "${base_kun}" worktree list --porcelain 2>/dev/null || true)
EOF
  return 1
}

kun_root() {
  local input="${JX_DEVENV_KUN_ROOT:-}" main_repo="" base_kun="" matched_wt=""
  if [ -z "${input}" ]; then
    if [ -d "${REPO}/../kun" ]; then
      base_kun="$(cd "${REPO}/../kun" && pwd)"
      matched_wt="$(match_kun_worktree "${base_kun}" || true)"
      input="${matched_wt:-${base_kun}}"
    else
      main_repo="$(main_repo_root || true)"
      if [ -n "${main_repo}" ] && [ -d "${main_repo}/../kun" ]; then
        base_kun="$(cd "${main_repo}/../kun" && pwd)"
        matched_wt="$(match_kun_worktree "${base_kun}" || true)"
        input="${matched_wt:-${base_kun}}"
      else
        input="${REPO}/../kun"
      fi
    fi
  fi
  [ -d "${input}" ] || die "找不到 Kun 的源码：${input}。用 JX_DEVENV_KUN_ROOT 指到 Kun 的检出目录（里面有 Kun.slnx）"
  input="$(cd "${input}" && pwd)"
  [ -f "${input}/Kun.slnx" ] && [ -f "${input}/hosts/Kun.Platform.Host/Kun.Platform.Host.csproj" ] && [ -f "${input}/hosts/Kun.Gateway.Host/Kun.Gateway.Host.csproj" ] \
    || die "${input} 不像 Kun 的检出目录（缺 Kun.slnx 或两个宿主的项目文件）"
  printf '%s\n' "${input}"
}

ota_root() {
  local candidate="${JX_DEVENV_OTA_ROOT:-}" main_repo=""
  if [ "${candidate}" = "none" ]; then return 0; fi
  if [ -n "${candidate}" ]; then
    if [ -f "${candidate}/server/src/Ota.Server/Ota.Server.csproj" ]; then
      (cd "${candidate}" && pwd)
    fi
    return 0
  fi
  if [ -n "${instance}" ] && [ "${instance}" != aspire ]; then
    return 0
  fi
  main_repo="$(main_repo_root || true)"
  for candidate in "${REPO}/../ota" "${REPO}/../../../project/own/ota" ${main_repo:+"${main_repo}/../ota"} ${main_repo:+"${main_repo}/../../../project/own/ota"}; do
    if [ -f "${candidate}/server/src/Ota.Server/Ota.Server.csproj" ]; then
      (cd "${candidate}" && pwd)
      return 0
    fi
  done
}

# ---------------------------------------------------------------------------------------------
# 端口

port_busy() {
  local port="$1"
  if [ -n "${HOSTED_RUNNER}" ]; then
    node -e 'const s=require("node:net").createServer();s.on("error",()=>process.exit(0));s.listen(Number(process.argv[1]),"127.0.0.1",()=>s.close(()=>process.exit(1)))' "$port"
    return $?
  fi
  if lsof -nP -iTCP:"${port}" -sTCP:LISTEN >/dev/null 2>&1; then return 0; fi
  if nc -z -G 1 127.0.0.1 "${port}" >/dev/null 2>&1; then return 0; fi
  return 1
}

# 挑一个端口：设了环境变量就用它（被占用就报错）；否则先用上次记下的，再从缺省值往上找空闲的。
CHOSEN_PORTS=" "
pick_port() {
  local name="$1" fallback="$2" wanted recorded port
  eval "wanted=\"\${${name}:-}\""
  if [ -n "${wanted}" ]; then
    [[ "${wanted}" =~ ^[1-9][0-9]{0,4}$ ]] && [ "${wanted}" -le 65535 ] || die "端口无效（${name}）"
    case "${CHOSEN_PORTS}" in *" ${wanted} "*) die "端口 ${wanted} 已被另一个服务选用（${name}）" ;; esac
    port_busy "${wanted}" && die "端口 ${wanted}（${name}）已经被占用，请先释放该端口再启动"
    CHOSEN_PORTS="${CHOSEN_PORTS}${wanted} "
    printf '%s\n' "${wanted}"
    return 0
  fi
  recorded=""
  if [ -f "${PORTS_FILE}" ]; then recorded="$(sed -n "s/^${name}=\\([0-9][0-9]*\\)\$/\\1/p" "${PORTS_FILE}")"; fi
  for port in ${recorded} $(seq "${fallback}" $((fallback + 60))); do
    case "${RESERVED_PORTS}${CHOSEN_PORTS}" in *" ${port} "*) continue ;; esac
    if ! port_busy "${port}"; then
      CHOSEN_PORTS="${CHOSEN_PORTS}${port} "
      printf '%s\n' "${port}"
      return 0
    fi
  done
  die "从 ${fallback} 往上没找到空闲端口（${name}）"
}

choose_ports() {
  IDENTITY_PORT="$(pick_port JX_DEVENV_IDENTITY_PORT 47910)"
  CHOSEN_PORTS="${CHOSEN_PORTS}${IDENTITY_PORT} "
  GATEWAY_PORT="$(pick_port JX_DEVENV_GATEWAY_PORT 47911)"
  CHOSEN_PORTS="${CHOSEN_PORTS}${GATEWAY_PORT} "
  GATEWAY_TLS_PORT="$(pick_port JX_DEVENV_GATEWAY_TLS_PORT 47912)"
  CHOSEN_PORTS="${CHOSEN_PORTS}${GATEWAY_TLS_PORT} "
  MODEL_PORT="$(pick_port JX_DEVENV_MODEL_PORT 47913)"
  CHOSEN_PORTS="${CHOSEN_PORTS}${MODEL_PORT} "
  PG_PORT="$(pick_port JX_DEVENV_PG_PORT 47914)"
  CHOSEN_PORTS="${CHOSEN_PORTS}${PG_PORT} "
  REDIS_PORT="$(pick_port JX_DEVENV_REDIS_PORT 47915)"
  CHOSEN_PORTS="${CHOSEN_PORTS}${REDIS_PORT} "
  MCP_RUNNER_PORT=""
  if [ "${instance}" = aspire ]; then
    MCP_RUNNER_PORT="$(pick_port JX_DEVENV_MCP_RUNNER_PORT 47918)"
    CHOSEN_PORTS="${CHOSEN_PORTS}${MCP_RUNNER_PORT} "
  fi
  OTA_PORT=""
  if [ -n "${OTA_ROOT:-}" ]; then
    OTA_PORT="$(pick_port JX_DEVENV_OTA_PORT 47924)"
    CHOSEN_PORTS="${CHOSEN_PORTS}${OTA_PORT} "
  fi
  cat > "${PORTS_FILE}" <<EOF
JX_DEVENV_IDENTITY_PORT=${IDENTITY_PORT}
JX_DEVENV_GATEWAY_PORT=${GATEWAY_PORT}
JX_DEVENV_GATEWAY_TLS_PORT=${GATEWAY_TLS_PORT}
JX_DEVENV_MODEL_PORT=${MODEL_PORT}
JX_DEVENV_PG_PORT=${PG_PORT}
JX_DEVENV_REDIS_PORT=${REDIS_PORT}
${MCP_RUNNER_PORT:+JX_DEVENV_MCP_RUNNER_PORT=${MCP_RUNNER_PORT}}
${OTA_PORT:+JX_DEVENV_OTA_PORT=${OTA_PORT}}
EOF
}

load_ports() {
  [ -f "${PORTS_FILE}" ] || return 1
  IDENTITY_PORT="$(sed -n 's/^JX_DEVENV_IDENTITY_PORT=//p' "${PORTS_FILE}")"
  GATEWAY_PORT="$(sed -n 's/^JX_DEVENV_GATEWAY_PORT=//p' "${PORTS_FILE}")"
  GATEWAY_TLS_PORT="$(sed -n 's/^JX_DEVENV_GATEWAY_TLS_PORT=//p' "${PORTS_FILE}")"
  MODEL_PORT="$(sed -n 's/^JX_DEVENV_MODEL_PORT=//p' "${PORTS_FILE}")"
  PG_PORT="$(sed -n 's/^JX_DEVENV_PG_PORT=//p' "${PORTS_FILE}")"
  REDIS_PORT="$(sed -n 's/^JX_DEVENV_REDIS_PORT=//p' "${PORTS_FILE}")"
  MCP_RUNNER_PORT="$(sed -n 's/^JX_DEVENV_MCP_RUNNER_PORT=//p' "${PORTS_FILE}")"
  OTA_PORT="$(sed -n 's/^JX_DEVENV_OTA_PORT=//p' "${PORTS_FILE}")"
}

endpoints() {
  ISSUER="http://127.0.0.1:${IDENTITY_PORT}/"
  GATEWAY="http://127.0.0.1:${GATEWAY_PORT}"
  GATEWAY_TLS="https://localhost:${GATEWAY_TLS_PORT}"
  MODEL_BASE="http://127.0.0.1:${MODEL_PORT}/v1"
  if [ -n "${HOSTED_RUNNER}" ]; then ISSUER='https://127.0.0.1:47916/'; AUDIENCE="${GATEWAY_TLS}"; fi
}

# ---------------------------------------------------------------------------------------------
# 进程：记录文件里有进程号、启动时间和一段命令行特征，停之前三样都对上才动它。

process_alive() { # 名字
  local file="${RUN}/$1.pid" pid started signature now_started now_command
  [ -f "${file}" ] || return 1
  pid="$(sed -n 1p "${file}")"; started="$(sed -n 2p "${file}")"; signature="$(sed -n 3p "${file}")"
  [ -n "${pid}" ] || return 1
  now_started="$(LC_ALL=C ps -p "${pid}" -o lstart= 2>/dev/null || true)"
  now_command="$(LC_ALL=C ps -p "${pid}" -o command= 2>/dev/null || true)"
  [ -n "${now_command}" ] && [ "${now_started}" = "${started}" ] && case "${now_command}" in *"${signature}"*) true ;; *) false ;; esac
}

launch() { # 名字 命令行特征 工作目录 -- 命令...
  local name="$1" signature="$2" dir="$3" pid started
  shift 4
  rm -f "${RUN}/${name}.pid"
  node "${HERE}/lib/launch.mjs" "${RUN}/${name}.pid.tmp" "${LOGS}/${name}.log" "${dir}" -- "$@"
  pid="$(cat "${RUN}/${name}.pid.tmp")"
  rm -f "${RUN}/${name}.pid.tmp"
  started="$(LC_ALL=C ps -p "${pid}" -o lstart= 2>/dev/null || true)"
  [ -n "${started}" ] || die "${name} 起来就退出了，看日志：${LOGS}/${name}.log"
  printf '%s\n%s\n%s\n' "${pid}" "${started}" "${signature}" > "${RUN}/${name}.pid"
}

stop_process() { # 名字
  local name="$1" file="${RUN}/$1.pid" pid i
  [ -f "${file}" ] || return 0
  pid="$(sed -n 1p "${file}")"
  if ! LC_ALL=C ps -p "${pid}" >/dev/null 2>&1; then
    info "  ${name}：进程 ${pid} 已经不在了"
    rm -f "${file}"
    return 0
  fi
  if ! process_alive "${name}"; then
    warn "  ${name}：进程 ${pid} 现在不是这套环境起的那一个（启动时间或命令行对不上），不动它"
    rm -f "${file}"
    return 0
  fi
  kill -TERM "${pid}" 2>/dev/null || true
  for i in $(seq 1 30); do
    LC_ALL=C ps -p "${pid}" >/dev/null 2>&1 || break
    sleep 1
  done
  if LC_ALL=C ps -p "${pid}" >/dev/null 2>&1 && process_alive "${name}"; then
    warn "  ${name}：30 秒没停下，强制结束 ${pid}"
    kill -KILL "${pid}" 2>/dev/null || true
    sleep 1
  fi
  if LC_ALL=C ps -p "${pid}" >/dev/null 2>&1; then
    warn "  ${name}：进程 ${pid} 还在"
    return 1
  fi
  info "  ${name}：已停（进程 ${pid}）"
  rm -f "${file}"
}

wait_http() { # 说明 地址 期望的内容 秒数 [日志名]
  local what="$1" url="$2" expected="$3" seconds="$4" name="${5:-}" i body
  for i in $(seq 1 "${seconds}"); do
    body="$(curl --noproxy '*' -ks --max-time 2 "${url}" 2>/dev/null || true)"
    case "${body}" in *"${expected}"*) return 0 ;; esac
    if [ -n "${name}" ] && ! process_alive "${name}"; then
      warn "${what}退出了。日志最后几行："
      tail -n 40 "${LOGS}/${name}.log" >&2 || true
      exit 1
    fi
    sleep 1
  done
  warn "${what} ${seconds} 秒内没有就绪（${url}）。日志：${LOGS}/${name}.log"
  [ -n "${name}" ] && tail -n 40 "${LOGS}/${name}.log" >&2
  exit 1
}

# ---------------------------------------------------------------------------------------------
# 容器

# 容器不在时 docker inspect 会先打一个空行再失败，所以按退出码判断。
container_state() {
  local status
  if status="$(docker inspect -f '{{.State.Status}}' "$1" 2>/dev/null)"; then printf '%s\n' "${status}"; else echo missing; fi
}

ours() { [ "$(docker inspect -f '{{index .Config.Labels "cn.jiangxin.dev-env"}}' "$1" 2>/dev/null || true)" = 1 ]; }

remove_container() {
  local name="$1"
  [ "$(container_state "${name}")" = missing ] && return 0
  if ! ours "${name}"; then
    warn "  容器 ${name} 不带这套环境的标签，不动它"
    return 0
  fi
  if [ -n "${HOSTED_RUNNER}" ]; then docker rm -fv "${name}" >/dev/null; else docker rm -f "${name}" >/dev/null; fi
  info "  已删除容器 ${name}"
}

start_containers() {
  info "起数据库与缓存（${PG_IMAGE} 在 127.0.0.1:${PG_PORT}，${REDIS_IMAGE} 在 127.0.0.1:${REDIS_PORT}）"
  local pg_net=(-p "127.0.0.1:${PG_PORT}:5432") redis_net=(-p "127.0.0.1:${REDIS_PORT}:6379")
  local pg_server=() redis_bind=()
  if [ -n "${HOSTED_RUNNER}" ]; then
    pg_net=(--network "container:${HOSTED_RUNNER}" --label "cn.jiangxin.hosted=${HOSTED_RUNNER}"); redis_net=("${pg_net[@]}")
    docker volume create --label "${LABEL}" --label "cn.jiangxin.hosted=${HOSTED_RUNNER}" "${PG_VOLUME}" >/dev/null
    pg_server=(postgres -c listen_addresses=127.0.0.1); redis_bind=(--bind 127.0.0.1)
  fi
  docker run -d --name "${PG_CONTAINER}" --label "${LABEL}" "${pg_net[@]}" \
    --env-file "${SECRETS}/pg.env" -v "${PG_VOLUME}:/var/lib/postgresql/data" "${PG_IMAGE}" ${pg_server[@]+"${pg_server[@]}"} >/dev/null
  docker run -d --name "${REDIS_CONTAINER}" --label "${LABEL}" "${redis_net[@]}" \
    "${REDIS_IMAGE}" redis-server ${redis_bind[@]+"${redis_bind[@]}"} --save "" --appendonly no >/dev/null
  wait_containers
}

wait_containers() {
  local i
  for i in $(seq 1 90); do
    if docker exec "${PG_CONTAINER}" pg_isready -U "${PG_ADMIN}" -d "${PG_DATABASE}" -h 127.0.0.1 >/dev/null 2>&1; then break; fi
    [ "${i}" = 90 ] && die "PostgreSQL 90 秒内没有就绪，看 docker logs ${PG_CONTAINER}"
    sleep 1
  done
  for i in $(seq 1 30); do
    if [ "$(docker exec "${REDIS_CONTAINER}" redis-cli ping 2>/dev/null || true)" = PONG ]; then break; fi
    [ "${i}" = 30 ] && die "Redis 30 秒内没有就绪，看 docker logs ${REDIS_CONTAINER}"
    sleep 1
  done
}

psql_admin() { docker exec -i "${PG_CONTAINER}" psql -X -q -v ON_ERROR_STOP=1 -U "${PG_ADMIN}" -d "${PG_DATABASE}"; }

# 部署侧建角色（迁移 Job 之前做的事）：迁移属主可建 schema；两个平台登录与网关审计登录是独立的 NOINHERIT 受限登录；审计函数属主是 NOLOGIN 角色；
# 库的 CONNECT 收回 PUBLIC 后逐个授予。口令来自状态目录，经标准输入交给 psql，不出现在命令行里。
create_roles() {
  if [ "$(printf "SELECT count(*) FROM pg_roles WHERE rolname IN ('%s', 'qian_migrator');\n" "${MIGRATOR_ROLE}" | docker exec -i "${PG_CONTAINER}" psql -X -tA -U "${PG_ADMIN}" -d "${PG_DATABASE}")" != 0 ]; then
    return 0
  fi
  info "建数据库角色"
  local restricted="NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION"
  # shellcheck disable=SC1091
  . "${SECRETS}/passwords.env"
  psql_admin <<SQL
BEGIN;
CREATE ROLE ${APP_ROLE} LOGIN PASSWORD '${PW_APP}' NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
GRANT CONNECT, TEMPORARY ON DATABASE ${PG_DATABASE} TO ${APP_ROLE};
GRANT USAGE ON SCHEMA public TO ${APP_ROLE};
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ${APP_ROLE};
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO ${APP_ROLE};
CREATE ROLE ${MIGRATOR_ROLE} LOGIN ${restricted} PASSWORD '${PW_MIGRATOR}';
CREATE ROLE ${AUTHZ_ROLE} LOGIN ${restricted} PASSWORD '${PW_AUTHZ}';
CREATE ROLE ${AUDIT_ROLE} LOGIN ${restricted} PASSWORD '${PW_AUDIT}';
CREATE ROLE ${AUDIT_WRITER_ROLE} NOLOGIN ${restricted};
CREATE ROLE ${GW_TENANT_ROLE} LOGIN ${restricted} PASSWORD '${PW_GW_TENANT}';
CREATE ROLE ${GW_PLATFORM_ROLE} LOGIN ${restricted} PASSWORD '${PW_GW_PLATFORM}';
CREATE ROLE ${GW_WRITER_ROLE} NOLOGIN ${restricted};
REVOKE ALL ON DATABASE ${PG_DATABASE} FROM PUBLIC;
GRANT CONNECT ON DATABASE ${PG_DATABASE} TO ${APP_ROLE}, ${AUTHZ_ROLE}, ${AUDIT_ROLE}, ${GW_TENANT_ROLE}, ${GW_PLATFORM_ROLE};
GRANT CONNECT, CREATE ON DATABASE ${PG_DATABASE} TO ${MIGRATOR_ROLE};
COMMIT;
SQL
  # 新库：上一份数据留下的引导标记和种子记录都作废。
  rm -f "${STATE}/bootstrapped" "${STATE}/seed.json" "${STATE}/accounts.json"
}

# ---------------------------------------------------------------------------------------------
# 状态目录里的密钥与配置（只在本机，目录权限 0700，文件 0600，git 忽略）

random_hex() { openssl rand -hex "$1"; }

write_secret() { # 文件 内容
  (umask 077 && printf '%s' "$2" > "$1")
}

prepare_secrets() {
  (umask 077 && mkdir -p "${STATE}" "${SECRETS}" "${CONFIG}" "${DATA}/identity-keys" "${DATA}/gateway-keys" "${RUN}" "${LOGS}/jobs" \
    "${SECRETS}/platform-mount/kun/trust-platform" "${SECRETS}/gateway-mount/kun/identity" "${SECRETS}/gateway-s2s")
  chmod 700 "${STATE}" "${SECRETS}"
  if [ ! -f "${SECRETS}/passwords.env" ]; then
    if docker volume inspect "${PG_VOLUME}" >/dev/null 2>&1; then
      die "数据库卷 ${PG_VOLUME} 已存在，当前状态目录缺少对应口令。请恢复原状态目录，或使用新的独立实例和状态目录。"
    fi
    (umask 077 && cat > "${SECRETS}/passwords.env" <<EOF
PW_ADMIN=$(random_hex 24)
PW_APP=$(random_hex 24)
PW_MIGRATOR=$(random_hex 24)
PW_AUTHZ=$(random_hex 24)
PW_AUDIT=$(random_hex 24)
PW_GW_TENANT=$(random_hex 24)
PW_GW_PLATFORM=$(random_hex 24)
EOF
)
    write_secret "${SECRETS}/gateway-client-secret" "$(random_hex 32)"
  fi
  # shellcheck disable=SC1091
  . "${SECRETS}/passwords.env"
  write_secret "${SECRETS}/pg.env" "POSTGRES_USER=${PG_ADMIN}
POSTGRES_DB=${PG_DATABASE}
POSTGRES_PASSWORD=${PW_ADMIN}
"
  # 连接串按这次的端口重写；口令不变。
  local base="Host=127.0.0.1;Port=${PG_PORT};Database=${PG_DATABASE}"
  write_secret "${SECRETS}/pg-admin" "${base};Username=${PG_ADMIN};Password=${PW_ADMIN}"
  write_secret "${SECRETS}/pg-app" "${base};Username=${APP_ROLE};Password=${PW_APP}"
  write_secret "${SECRETS}/pg-migrator" "${base};Username=${MIGRATOR_ROLE};Password=${PW_MIGRATOR}"
  write_secret "${SECRETS}/pg-platform-authz" "${base};Username=${AUTHZ_ROLE};Password=${PW_AUTHZ}"
  write_secret "${SECRETS}/pg-platform-audit" "${base};Username=${AUDIT_ROLE};Password=${PW_AUDIT}"
  write_secret "${SECRETS}/pg-gateway-audit-tenant" "${base};Username=${GW_TENANT_ROLE};Password=${PW_GW_TENANT}"
  write_secret "${SECRETS}/pg-gateway-audit-platform" "${base};Username=${GW_PLATFORM_ROLE};Password=${PW_GW_PLATFORM}"
  write_secret "${SECRETS}/redis" "127.0.0.1:${REDIS_PORT}"
  cp "${SECRETS}/gateway-client-secret" "${SECRETS}/gateway-mount/kun/identity/client-secret"
  chmod 600 "${SECRETS}/gateway-mount/kun/identity/client-secret"
  if [ "${instance}" = aspire ] && [ ! -f "${SECRETS}/mcp-runner-token" ]; then
    write_secret "${SECRETS}/mcp-runner-token" "$(random_hex 24)"
  fi
  # 身份服务的签名、加密证书（RSA，自签名）：只给本机的身份服务签发令牌用。
  local purpose
  for purpose in signing encryption; do
    if [ ! -f "${SECRETS}/identity-${purpose}.key" ]; then
      (umask 077 && openssl req -x509 -newkey rsa:2048 -nodes -days 3650 -subj "/CN=jx-devenv identity ${purpose}" \
        -keyout "${SECRETS}/identity-${purpose}.key" -out "${SECRETS}/identity-${purpose}.crt" >/dev/null 2>&1) || die "生成身份服务的${purpose}证书失败"
    fi
  done
  # 网关 HTTPS 监听证书：若本机已有受系统钥匙串信任的 dotnet dev-certs 开发证书则优先导出复用（支持 IDE 内置浏览器直接预览），否则回退自签名证书。
  if [ ! -f "${SECRETS}/gateway-tls.key" ] || ! openssl x509 -checkend 86400 -noout -in "${SECRETS}/gateway-tls.crt" >/dev/null 2>&1; then
    rm -f "${SECRETS}/gateway-tls.key" "${SECRETS}/gateway-tls.crt"
    if command -v dotnet >/dev/null 2>&1 && dotnet dev-certs https --check --trust >/dev/null 2>&1 \
      && (umask 077 && dotnet dev-certs https --export-path "${SECRETS}/gateway-tls.crt" --format Pem --no-password >/dev/null 2>&1) \
      && [ -f "${SECRETS}/gateway-tls.key" ]; then
      chmod 600 "${SECRETS}/gateway-tls.key" "${SECRETS}/gateway-tls.crt"
    else
      rm -f "${SECRETS}/gateway-tls.key" "${SECRETS}/gateway-tls.crt"
      (umask 077 && openssl req -x509 -newkey rsa:2048 -nodes -days 365 -subj "/CN=localhost" \
        -addext "subjectAltName=DNS:localhost,IP:127.0.0.1,IP:::1" -addext "extendedKeyUsage=serverAuth" \
        -keyout "${SECRETS}/gateway-tls.key" -out "${SECRETS}/gateway-tls.crt" >/dev/null 2>&1) || die "生成网关的 TLS 证书失败"
    fi
  fi
}

AUTH_PAGES="${REPO}/apps/console/dist/auth"
ADMIN_PAGES="${REPO}/apps/console/dist/admin"

prepare_pages() {
  if [ ! -f "${AUTH_PAGES}/index.html" ] || [ ! -f "${ADMIN_PAGES}/index.html" ] || [ "${JX_DEVENV_BUILD_PAGES:-0}" = 1 ]; then
    [ -d "${REPO}/node_modules" ] || die "认证页和管理端还没有构建，仓库根也没装依赖：先在仓库根跑 pnpm install --frozen-lockfile"
    need pnpm "按仓库根 package.json 的 packageManager 装 pnpm"
    info "构建认证页与管理端（apps/console）"
    (umask "${ORIGINAL_UMASK}" && cd "${REPO}" && pnpm --filter @jx/console build:auth >"${LOGS}/build-pages.log" 2>&1 \
      && pnpm --filter @jx/console build:admin >>"${LOGS}/build-pages.log" 2>&1) \
      || die "构建认证页或管理端失败，看 ${LOGS}/build-pages.log"
  fi
  # 网关托管的外壳目录：根上的 index.html 与 admin/ 都链到管理端的构建产物，/admin/ 下的页面导航回的就是管理端。
  mkdir -p "${STATE}/shell"
  ln -sfn "${ADMIN_PAGES}" "${STATE}/shell/admin"
  ln -sfn "${ADMIN_PAGES}/index.html" "${STATE}/shell/index.html"
}

build_kun() {
  if [ "${JX_DEVENV_SKIP_BUILD:-0}" = 1 ]; then
    [ -f "${PLATFORM_DLL}" ] && [ -f "${GATEWAY_DLL}" ] || die "JX_DEVENV_SKIP_BUILD=1，可还没有构建好的宿主：${PLATFORM_DLL}"
    if [ -n "${OTA_ROOT:-}" ] && [ ! -f "${OTA_DLL}" ]; then
      info "构建 OTA 软件市场后端（Release）"
      (umask "${ORIGINAL_UMASK}" && cd "${OTA_ROOT}" && DOTNET_CLI_TELEMETRY_OPTOUT=1 DOTNET_NOLOGO=1 \
        dotnet build server/src/Ota.Server/Ota.Server.csproj -c Release -nologo -v quiet >"${LOGS}/build-ota.log" 2>&1) \
        || { tail -n 30 "${LOGS}/build-ota.log" >&2; die "构建 Ota.Server 失败，看 ${LOGS}/build-ota.log"; }
    fi
    return 0
  fi
  # 这里通过 dotnet 运行网关 DLL。仅构建托管目标，原生发布使用 Kun 自己的发布流程。
  info "构建 Kun 的平台宿主与网关（Release，第一次要几分钟）"
  (umask "${ORIGINAL_UMASK}" && cd "${KUN_ROOT}" && DOTNET_CLI_TELEMETRY_OPTOUT=1 DOTNET_NOLOGO=1 \
    dotnet build hosts/Kun.Platform.Host/Kun.Platform.Host.csproj -c Release -nologo -v quiet >"${LOGS}/build-kun.log" 2>&1 \
    && DOTNET_CLI_TELEMETRY_OPTOUT=1 DOTNET_NOLOGO=1 dotnet build hosts/Kun.Gateway.Host/Kun.Gateway.Host.csproj -c Release -p:PublishAot=false -nologo -v quiet >>"${LOGS}/build-kun.log" 2>&1) \
    || { tail -n 30 "${LOGS}/build-kun.log" >&2; die "构建 Kun 失败，看 ${LOGS}/build-kun.log"; }
  if [ -n "${OTA_ROOT:-}" ]; then
    info "构建 OTA 软件市场后端（Release）"
    (umask "${ORIGINAL_UMASK}" && cd "${OTA_ROOT}" && DOTNET_CLI_TELEMETRY_OPTOUT=1 DOTNET_NOLOGO=1 \
      dotnet build server/src/Ota.Server/Ota.Server.csproj -c Release -nologo -v quiet >"${LOGS}/build-ota.log" 2>&1) \
      || { tail -n 30 "${LOGS}/build-ota.log" >&2; die "构建 Ota.Server 失败，看 ${LOGS}/build-ota.log"; }
  fi
}

write_config() {
  # 平台宿主的环境 overlay（JSON 也是合法的 YAML）：两个平台登录的角色、审计链、身份发行方，打开模型组件并登记经评审的出口（本机假模型）。
  node -e '
const [file, issuer, upstreamId, baseUrl, authz, audit] = process.argv.slice(1)
const overlay = [
  { id: "authz", config: { advancedMode: false, platformRole: authz } },
  { id: "audit", config: { chain: { store: "pg", platformRole: audit } } },
  { id: "events", config: {} },
  { id: "identity", config: { issuer } },
  { id: "model-gateway", disabled: false, config: { approvedUpstreams: [{ id: upstreamId, provider: "openai-compatible", baseUrl }] } },
]
require("node:fs").writeFileSync(file, JSON.stringify(overlay, null, 2) + "\n")
' "${CONFIG}/environment.yml" "${ISSUER}" "${UPSTREAM_ID}" "${MODEL_BASE}" "${AUTHZ_ROLE}" "${AUDIT_ROLE}"
  # 给种子脚本、端到端验证和人看的一份地址清单。
  node -e '
const [file, issuer, gateway, gatewayTls, modelBase, audience, desktop, desktopName, seed, gatewayClient, tenantCode, tenantName, upstreamId, operator, operatorName, admin, adminName, state, pgPort, redisPort, pgContainer, pgVolume, redisContainer, mcpRunnerPort, otaPort] = process.argv.slice(1)
const value = {
  issuer, gateway, gatewayTls, admin: gatewayTls + "/admin/", audience,
  ...(process.env.JX_DEVENV_APPHOST_PID && { appHostPid: Number(process.env.JX_DEVENV_APPHOST_PID) }),
  ...(mcpRunnerPort && { mcpRunner: { baseUrl: "http://127.0.0.1:" + mcpRunnerPort } }),
  ...(otaPort && { ota: { baseUrl: "http://127.0.0.1:" + otaPort } }),
  clients: { desktop, desktopName, seed, gateway: gatewayClient, ...(issuer.startsWith("https:") && { workspace: "jx-hosted-workspace" }) },
  tenant: { code: tenantCode, name: tenantName },
  operator: { username: operator, displayName: operatorName },
  demoAdmin: { username: admin, displayName: adminName },
  upstream: { id: upstreamId, label: "本机假模型", baseUrl: modelBase },
  models: [
    { name: "jx-mock-chat", label: "本机假模型", remoteName: "jx-mock-1", capacity: 32768 },
    { name: "jx-mock-chat-long", label: "本机假模型（长上下文）", remoteName: "jx-mock-1", capacity: 131072 },
  ],
  infrastructure: { pgPort: Number(pgPort), redisPort: Number(redisPort), pgContainer, pgVolume, redisContainer },
  accounts: state + "/accounts.json",
  logs: state + "/logs",
  mockModelRequests: state + "/logs/mock-model-requests.jsonl",
}
const fs = require("node:fs")
const tmp = file + "." + process.pid + ".tmp"
fs.writeFileSync(tmp, JSON.stringify(value, null, 2) + "\n")
fs.renameSync(tmp, file)
' "${STATE}/endpoints.json" "${ISSUER}" "${GATEWAY}" "${GATEWAY_TLS}" "${MODEL_BASE}" "${AUDIENCE}" "${DESKTOP_CLIENT}" "${DESKTOP_NAME}" "${SEED_CLIENT}" "${GATEWAY_CLIENT}" \
    "${TENANT_CODE}" "${TENANT_NAME}" "${UPSTREAM_ID}" "${OPERATOR_USERNAME}" "${OPERATOR_DISPLAY}" "${DEMO_ADMIN_USERNAME}" "${DEMO_ADMIN_DISPLAY}" "${STATE}" \
    "${PG_PORT}" "${REDIS_PORT}" "${PG_CONTAINER}" "${PG_VOLUME}" "${REDIS_CONTAINER}" "${MCP_RUNNER_PORT:-}" "${OTA_PORT:-}"
}

# 平台宿主的启动参数（Job 和在线副本共用）。不含凭据：凭据都在状态目录的文件里，参数里只有文件路径。
platform_args() {
  PLATFORM_ARGS=(
    "--environment=Development"
    "--urls=http://127.0.0.1:${IDENTITY_PORT}"
    "--patch" "${CONFIG}/environment.yml"
    "--Root=${KUN_ROOT}"
    "--S2S:Issuer=${S2S_ISSUER}"
    "--S2S:JwksUri=${GATEWAY}/.well-known/jwks.json"
    "--S2S:AllowHttpJwks=true"
    "--Secrets:MountRoot=${SECRETS}/platform-mount"
    "--Trust:PlatformKeys:0:PublicKey=secretRef://platform/trust/platform"
    "--SystemRevisions:SignaturesFile=${CONFIG}/system-revisions.json"
    "--ConnectionFiles:App=${SECRETS}/pg-app"
    "--ConnectionFiles:PlatformAuthz=${SECRETS}/pg-platform-authz"
    "--ConnectionFiles:PlatformAudit=${SECRETS}/pg-platform-audit"
    "--ConnectionFiles:Redis=${SECRETS}/redis"
    "--Identity:InProcess=true"
    # 演示空间和平台运营分别登录，不能随前端 first-run-v1 标记切到单企业模式。
    "--Identity:SingleEnterprise=false"
    "--Identity:AllowLoopbackHttp=true"
    "--Identity:PagesRoot=${AUTH_PAGES}"
    "--Identity:DataProtectionKeysDirectory=${DATA}/identity-keys"
    "--Identity:SigningCertificate=${SECRETS}/identity-signing.crt"
    "--Identity:SigningKey=${SECRETS}/identity-signing.key"
    "--Identity:EncryptionCertificate=${SECRETS}/identity-encryption.crt"
    "--Identity:EncryptionKey=${SECRETS}/identity-encryption.key"
    "--Identity:Clients:0:ClientId=${GATEWAY_CLIENT}"
    "--Identity:Clients:0:SecretFile=${SECRETS}/gateway-client-secret"
    "--Identity:Clients:0:RedirectUri=${GATEWAY_TLS}/auth/callback"
    "--Identity:Clients:0:Resource=${AUDIENCE}"
    "--Identity:Clients:1:ClientId=${DESKTOP_CLIENT}"
    "--Identity:Clients:1:ClientType=public"
    "--Identity:Clients:1:DisplayName=${DESKTOP_NAME}"
    "--Identity:Clients:1:RedirectUri=http://127.0.0.1/callback"
    "--Identity:Clients:1:Resource=${AUDIENCE}"
    "--Identity:Clients:2:ClientId=${SEED_CLIENT}"
    "--Identity:Clients:2:ClientType=public"
    "--Identity:Clients:2:DisplayName=${SEED_NAME}"
    "--Identity:Clients:2:RedirectUri=http://127.0.0.1/callback"
    "--Identity:Clients:2:Resource=${AUDIENCE}"
  )
  if [ -n "${MCP_RUNNER_PORT:-}" ] && [ -f "${SECRETS}/mcp-runner-token" ]; then
    PLATFORM_ARGS+=(
      "--Identity:Connectors:RunnerUrl=http://127.0.0.1:${MCP_RUNNER_PORT}"
      "--Identity:Connectors:RunnerTokenFile=${SECRETS}/mcp-runner-token"
      "--Identity:Connections:EgressProxy=http://127.0.0.1:${MCP_RUNNER_PORT}/"
      "--Identity:Connections:LandingPath=/login/account/connections"
    )
  fi
  if [ -n "${HOSTED_RUNNER}" ]; then
    PLATFORM_ARGS+=("--Kestrel:Endpoints:Http:Url=http://127.0.0.1:${IDENTITY_PORT}"
      "--Kestrel:Endpoints:Https:Url=${ISSUER}" "--Kestrel:Endpoints:Https:Certificate:Path=${SECRETS}/gateway-tls.crt"
      "--Kestrel:Endpoints:Https:Certificate:KeyPath=${SECRETS}/gateway-tls.key"
      "--Identity:Clients:3:ClientId=jx-hosted-workspace" "--Identity:Clients:3:SecretFile=${SECRETS}/workspace-mount/jiangxin/identity/client-secret"
      "--Identity:Clients:3:RedirectUri=https://127.0.0.2:47917/auth/callback" "--Identity:Clients:3:Resource=${AUDIENCE}")
  fi
}

run_job() { # 名字 说明 Job 开关 额外参数...
  local name="$1" what="$2"
  shift 2
  info "${what}"
  if ! (cd "${STATE}" && dotnet "${PLATFORM_DLL}" "$@" "${PLATFORM_ARGS[@]}" >"${LOGS}/jobs/${name}.log" 2>&1); then
    tail -n 40 "${LOGS}/jobs/${name}.log" >&2
    die "${what}失败，看 ${LOGS}/jobs/${name}.log"
  fi
}

gateway_args() {
  GATEWAY_ARGS=(
    "--environment=Development"
    "--Config:Source=host"
    "--Kestrel:Endpoints:Http:Url=http://localhost:${GATEWAY_PORT}"
    "--Kestrel:Endpoints:Https:Url=https://localhost:${GATEWAY_TLS_PORT}"
    "--Kestrel:Endpoints:Https:Certificate:Path=${SECRETS}/gateway-tls.crt"
    "--Kestrel:Endpoints:Https:Certificate:KeyPath=${SECRETS}/gateway-tls.key"
    "--Gateway:IdentityIssuer=${ISSUER}"
    "--Gateway:IdentityAudience=${AUDIENCE}"
    "--Gateway:Issuer=${S2S_ISSUER}"
    "--Gateway:SigningKeyPath=${SECRETS}/gateway-s2s/private.pem"
    "--Gateway:PublicKeyPath=${SECRETS}/gateway-s2s/public.pem"
    "--Gateway:Clusters:0:Address=http://127.0.0.1:${IDENTITY_PORT}/"
    "--Gateway:Clusters:1:Address=http://127.0.0.1:${IDENTITY_PORT}/"
    "--Gateway:RateLimits:KeyPrefix=jx-devenv:gateway:rate"
    "--Gateway:RateLimits:IpPermitLimit=10000"
    "--Gateway:RateLimits:TenantPermitLimit=10000"
    "--Gateway:RateLimits:UserPermitLimit=10000"
    "--Identity:ClientId=${GATEWAY_CLIENT}"
    "--Identity:RedirectUri=${GATEWAY_TLS}/auth/callback"
    "--Identity:RequireSecureCookies=false"
    "--Identity:SecretMountRoot=${SECRETS}/gateway-mount"
    "--Identity:DataProtectionKeysDirectory=${DATA}/gateway-keys"
    "--ConnectionFiles:Audit=${SECRETS}/pg-gateway-audit-tenant"
    "--ConnectionFiles:PlatformAudit=${SECRETS}/pg-gateway-audit-platform"
    "--ConnectionFiles:Redis=${SECRETS}/redis"
    "--Audit:TenantRole=${GW_TENANT_ROLE}"
    "--Audit:PlatformRole=${GW_PLATFORM_ROLE}"
    "--Audit:FunctionOwner=${GW_WRITER_ROLE}"
    "--Shell:Root=${STATE}/shell"
  )
  if [ -n "${OTA_PORT:-}" ]; then
    local ota_idx platform_idx
    ota_idx="$(node -e 'const c=JSON.parse(require("node:fs").readFileSync(process.argv[1],"utf8"));const r=c.Gateway?.Routes??[];const i=r.findIndex(x=>x.Id==="platform");console.log(i>=0?i:r.length)' "${KUN_ROOT}/hosts/Kun.Gateway.Host/appsettings.json")"
    platform_idx="$((ota_idx + 1))"
    GATEWAY_ARGS+=(
      "--Gateway:Clusters:2:Id=ota-market"
      "--Gateway:Clusters:2:Address=http://127.0.0.1:${OTA_PORT}/"
      "--Gateway:Routes:${ota_idx}:Id=ota-apps"
      "--Gateway:Routes:${ota_idx}:Path=/api/apps/ota/{**rest}"
      "--Gateway:Routes:${ota_idx}:Cluster=ota-market"
      "--Gateway:Routes:${ota_idx}:RateLimiterPolicy=user"
      "--Gateway:Routes:${ota_idx}:Streaming=true"
      "--Gateway:Routes:${ota_idx}:ActivityTimeoutSeconds=1800"
      "--Gateway:Routes:${platform_idx}:Id=platform"
      "--Gateway:Routes:${platform_idx}:Path=/api/{**rest}"
      "--Gateway:Routes:${platform_idx}:Cluster=jiangxin-platform"
      "--Gateway:Routes:${platform_idx}:RateLimiterPolicy=tenant"
    )
  fi
}

ota_args() {
  mkdir -p "${DATA}/ota"
  OTA_ARGS=(
    "--environment=Development"
    "--Urls=http://127.0.0.1:${OTA_PORT}"
    "--urls=http://127.0.0.1:${OTA_PORT}"
    "--Ota:DataDir=${DATA}/ota"
    "--Ota:PublicBaseUrl=${JX_DEVENV_OTA_PUBLIC_BASE_URL:-http://127.0.0.1:${OTA_PORT}}"
    "--Ota:Kun:BoundTenantId=${JX_DEVENV_OTA_TENANT_ID:-}"
    "--Ota:Kun:GatewayConsoleOnly=true"
    "--Ota:Kun:Issuer=${ISSUER}"
    "--Ota:Kun:AppCode=ota_market"
    "--Ota:Kun:GatewayS2sIssuer=${S2S_ISSUER}"
    "--Ota:Kun:GatewayS2sJwksUri=${GATEWAY}/.well-known/jwks.json"
    "--Ota:Kun:GatewayS2sAudience=ota-market"
    "--Ota:Kun:ConsoleUrl=${GATEWAY}/admin/"
  )
}

anything_running() {
  local name
  for name in mock-model platform ota gateway; do
    if process_alive "${name}"; then return 0; fi
  done
  [ "$(container_state "${PG_CONTAINER}")" = running ] || [ "$(container_state "${REDIS_CONTAINER}")" = running ]
}

on_up_exit() {
  local code="$1"
  [ "${code}" = 0 ] && return 0
  warn ""
  warn "没有起完。日志在 ${LOGS}/；已经起了的进程和容器不会自己停，收拾用 tools/dev-env/dev-env.sh down"
}

# ---------------------------------------------------------------------------------------------
# 命令

check_prerequisites() {
  need docker "装 Docker Desktop 或别的 Docker 引擎"
  need node "装 Node 22.18 以上"
  need dotnet "装 .NET SDK 10.0.100 以上（版本见 Kun 的 global.json）"
  need openssl "系统自带"
  need curl "系统自带"
  if [ -z "${HOSTED_RUNNER}" ]; then need nc "系统自带"; need lsof "系统自带"; fi
  docker info >/dev/null 2>&1 || die "Docker 引擎没有运行"
  dotnet --list-sdks 2>/dev/null | grep -q '^10\.' || die "没有 .NET 10 的 SDK（Kun 的 global.json 要 10.0.100 以上），先装好或把它放进 PATH"
}

ensure_kun_dotnet() {
  if (cd "${KUN_ROOT}" && dotnet --version >/dev/null 2>&1); then
    return 0
  fi
  local candidate main_repo=""
  main_repo="$(main_repo_root || true)"
  for candidate in "${HOME}/.dotnet" "${HERE}/aspire/.aspire/dotnet" ${main_repo:+"${main_repo}/tools/dev-env/aspire/.aspire/dotnet"}; do
    if [ -x "${candidate}/dotnet" ] && (cd "${KUN_ROOT}" && DOTNET_ROOT="${candidate}" PATH="${candidate}:${PATH}" dotnet --version >/dev/null 2>&1); then
      export DOTNET_ROOT="${candidate}"
      export PATH="${candidate}:${PATH}"
      return 0
    fi
  done
  local required_sdk="" local_dotnet="${HERE}/aspire/.aspire/dotnet"
  if [ -f "${KUN_ROOT}/global.json" ]; then
    required_sdk="$(node -e 'const fs=require("node:fs");try{console.log(JSON.parse(fs.readFileSync(process.argv[1],"utf8")).sdk?.version||"")}catch{}' "${KUN_ROOT}/global.json")"
  fi
  [ -n "${required_sdk}" ] || die "当前 PATH 中的 dotnet 不满足 ${KUN_ROOT}/global.json，且无法解析所需的 SDK 版本"
  info "本机 dotnet 版本低于 Kun global.json 要求的 ${required_sdk}，正在安装匹配的 .NET SDK 至 ${local_dotnet}"
  (umask "${ORIGINAL_UMASK}" && mkdir -p "${local_dotnet}" \
    && curl -fsSL https://dot.net/v1/dotnet-install.sh | bash /dev/stdin --version "${required_sdk}" --install-dir "${local_dotnet}") \
    || die "自动安装 .NET SDK ${required_sdk} 失败"
  export DOTNET_ROOT="${local_dotnet}"
  export PATH="${local_dotnet}:${PATH}"
  (cd "${KUN_ROOT}" && dotnet --version >/dev/null 2>&1) || die "安装后仍不满足 ${KUN_ROOT}/global.json 要求的 .NET SDK ${required_sdk}"
}

kun_paths() {
  KUN_ROOT="$(kun_root)"
  OTA_ROOT="$(ota_root)"
  ensure_kun_dotnet
  PLATFORM_DLL="${KUN_ROOT}/hosts/Kun.Platform.Host/bin/Release/net10.0/Kun.Platform.Host.dll"
  GATEWAY_DLL="${KUN_ROOT}/hosts/Kun.Gateway.Host/bin/Release/net10.0/Kun.Gateway.Host.dll"
  GATEWAY_DIR="$(dirname "${GATEWAY_DLL}")"
  OTA_DLL=""
  OTA_DIR=""
  if [ -n "${OTA_ROOT}" ]; then
    OTA_DLL="${OTA_ROOT}/server/src/Ota.Server/bin/Release/net10.0/ota-server.dll"
    OTA_DIR="${OTA_ROOT}/server/src/Ota.Server"
  fi
}

prepare_environment() {
  choose_ports
  endpoints
  info "状态目录：${STATE}"
  info "Kun 的源码：${KUN_ROOT}"
  prepare_secrets
  write_config
}

prepare_kun_build() {
  build_kun
  node "${HERE}/lib/sign-system-revisions.mjs" "${KUN_ROOT}/plugins" "${SECRETS}/system-revisions.key" "${CONFIG}/system-revisions.json" \
    "${SECRETS}/platform-mount/kun/trust-platform/public-key" >"${LOGS}/jobs/sign-system-revisions.log" 2>&1 \
    || { cat "${LOGS}/jobs/sign-system-revisions.log" >&2; die "生成系统组件修订的签名清单失败"; }
}

prepare_build() {
  prepare_pages
  prepare_kun_build
}

run_platform_jobs() {
  local bootstrap="${1:-1}"
  platform_args
  local arg
  if [ -f "${SECRETS}/connections-host.args" ]; then
    [ -n "${instance}" ] && [ -f "${SECRETS}/connections-vault-migration" ] || die "连接器验收需要独立实例和离线迁移登录"
    while IFS= read -r arg; do
      case "${arg}" in
        --Identity:Connections:LandingPath=*|--Identity:Connections:Connectors:0:*=*|--Identity:Connections:Vault:*=*) vault_args+=("${arg}") ;;
        *) die "连接器验收的身份宿主配置无效" ;;
      esac
    done < "${SECRETS}/connections-host.args"
    rm -f "${SECRETS}/connections-host.args"
    vault_migration_arg="--Identity:Connections:Vault:MigrationConnectionFile=${SECRETS}/connections-vault-migration"
  fi
  run_job migrate "迁移数据库（--migrate-only）" --migrate-only \
    "--ConnectionFiles:Migrations=${SECRETS}/pg-migrator" "--ConnectionFiles:MigrationAdmin=${SECRETS}/pg-admin" \
    "--Migrations:AppRole=${APP_ROLE}" "--Migrations:AuditWriterRole=${AUDIT_WRITER_ROLE}" \
    "--Migrations:GatewayAudit:TenantRole=${GW_TENANT_ROLE}" "--Migrations:GatewayAudit:PlatformRole=${GW_PLATFORM_ROLE}" \
    "--Migrations:GatewayAudit:FunctionOwner=${GW_WRITER_ROLE}" ${vault_migration_arg:+"${vault_migration_arg}"} ${vault_args[@]+"${vault_args[@]}"}
  if [ -n "${vault_migration_arg}" ]; then rm -f "${SECRETS}/connections-vault-migration"; fi
  run_job system-revisions "安装并激活系统组件修订（--install-system-revisions）" --install-system-revisions
  if [ "${bootstrap}" = 1 ] && [ ! -f "${STATE}/bootstrapped" ]; then
    # 引导口令照 Kun 的做法从文件读；平台运营首登换掉它以后，种子脚本把这个文件删掉。
    [ -f "${SECRETS}/bootstrap-operator-password" ] || write_secret "${SECRETS}/bootstrap-operator-password" "Jx7-$(random_hex 12)"
    run_job bootstrap-operator "引导首个平台运营账号（--bootstrap-operator）" --bootstrap-operator \
      "--Bootstrap:Username=${OPERATOR_USERNAME}" "--Bootstrap:DisplayName=${OPERATOR_DISPLAY}" "--Bootstrap:PasswordFile=${SECRETS}/bootstrap-operator-password"
    : > "${STATE}/bootstrapped"
  fi
}

cmd_up() {
  local started_at
  started_at="$(date +%s)"
  local vault_migration_arg="" vault_args=()
  check_prerequisites
  kun_paths
  if [ -d "${STATE}" ] && anything_running; then
    die "这套环境已经有东西在运行（看 dev-env.sh status）；要重起先 dev-env.sh down"
  fi
  mkdir -p "${STATE}" "${RUN}" "${LOGS}/jobs"
  if [ -n "${instance}" ]; then printf '%s\n' "${instance}" > "${STATE}/instance"; fi
  chmod 700 "${STATE}"
  trap 'on_up_exit $?' EXIT
  # 上次没停干净留下的、已经不在运行的容器（比如重启过机器）：是这套环境的就删掉重建，数据在卷里。
  remove_container "${PG_CONTAINER}"
  remove_container "${REDIS_CONTAINER}"

  prepare_environment
  prepare_build
  start_containers
  create_roles
  run_platform_jobs

  info "起假模型上游（${MODEL_BASE}）"
  MOCK_MODEL_HOST=127.0.0.1 MOCK_MODEL_PORT="${MODEL_PORT}" MOCK_MODEL_LOG="${LOGS}/mock-model-requests.jsonl" \
    launch mock-model "tools/mock-model/server.mjs" "${REPO}" -- node "${REPO}/tools/mock-model/server.mjs"
  wait_http "假模型" "http://127.0.0.1:${MODEL_PORT}/healthz" '"ok":true' 30 mock-model

  info "起平台宿主（身份服务在 ${ISSUER}）"
  launch platform "Kun.Platform.Host.dll" "${STATE}" -- dotnet "${PLATFORM_DLL}" "${PLATFORM_ARGS[@]}" ${vault_args[@]+"${vault_args[@]}"}
  wait_http "平台宿主" "http://127.0.0.1:${IDENTITY_PORT}/readyz" "ready" 120 platform

  if [ -n "${OTA_PORT:-}" ] && [ -n "${OTA_DLL:-}" ]; then
    info "起 OTA 软件市场后端（http://127.0.0.1:${OTA_PORT}）"
    ota_args
    launch ota "ota-server.dll" "${OTA_DIR}" -- dotnet "${OTA_DLL}" "${OTA_ARGS[@]}"
    wait_http "OTA 软件市场" "http://127.0.0.1:${OTA_PORT}/healthz" "Healthy" 60 ota
  fi

  info "起网关（${GATEWAY}，浏览器用 ${GATEWAY_TLS}）"
  gateway_args
  launch gateway "Kun.Gateway.Host.dll" "${GATEWAY_DIR}" -- dotnet "${GATEWAY_DLL}" "${GATEWAY_ARGS[@]}"
  wait_http "网关" "${GATEWAY}/readyz" "Healthy" 120 gateway

  node "${HERE}/lib/seed.mjs" "${STATE}" ${vault_migration_arg:+--connector-isolation} || die "种子数据没有做完。修好以后可以单独重跑：node tools/dev-env/lib/seed.mjs ${STATE}"

  info ""
  info "本机联调环境已就绪（用了 $(( $(date +%s) - started_at )) 秒）。"
  print_env
}

print_env() {
  cat <<EOF

各个服务：
  身份服务（OIDC 发行方，同在平台宿主里）  ${ISSUER}
  网关（桌面端与脚本用，HTTP）             ${GATEWAY}
  网关（浏览器用，HTTPS，自签名证书）       ${GATEWAY_TLS}
  假模型上游                               ${MODEL_BASE}
  PostgreSQL / Redis                       127.0.0.1:${PG_PORT} / 127.0.0.1:${REDIS_PORT}

桌面端（apps/desktop）设这两个环境变量再 npm run dev（不要同时设 JX_MODEL_BASE_URL，否则不走平台的模型）：
  export JX_DESKTOP_PLATFORM_ISSUER=${ISSUER}
  export JX_DESKTOP_PLATFORM_GATEWAY=${GATEWAY}
  客户端编号用缺省的 ${DESKTOP_CLIENT}。不开窗口的端到端验证：apps/desktop 下 npm run e2e:dev-env

管理端：浏览器打开 ${GATEWAY_TLS}/admin/（自签名证书，浏览器会提示，确认继续），用平台运营账号登录。
  改了管理端：仓库根 pnpm --filter @jx/console build:admin，刷新页面即可。
认证页：身份服务直接托管 apps/console/dist/auth/。改了以后 pnpm --filter @jx/console build:auth，刷新即可。
  只看页面：JX_AUTH_DEV_API=http://127.0.0.1:${IDENTITY_PORT} pnpm --filter @jx/console dev:auth

账号与口令：${STATE}/accounts.json（只有你能读；平台运营 ${OPERATOR_USERNAME}，「${TENANT_NAME}」的管理员 ${DEMO_ADMIN_USERNAME}）
日志：${LOGS}/
停：tools/dev-env/dev-env.sh down（加 --purge 连数据一起清）
EOF
}

cmd_env() {
  load_ports || die "还没有起过（没有 ${PORTS_FILE}）"
  endpoints
  print_env
}

cmd_down() {
  local purge=0
  case "${1:-}" in
    --purge) purge=1 ;;
    "") ;;
    *) die "用法：dev-env.sh down [--purge]" ;;
  esac
  info "停进程"
  local name failed=0
  for name in gateway ota platform mock-model; do
    stop_process "${name}" || failed=1
  done
  if command -v docker >/dev/null 2>&1 && docker info >/dev/null 2>&1; then
    info "删容器"
    remove_container "${REDIS_CONTAINER}"
    remove_container "${PG_CONTAINER}"
    if [ "${purge}" = 1 ] && docker volume inspect "${PG_VOLUME}" >/dev/null 2>&1; then
      docker volume rm "${PG_VOLUME}" >/dev/null && info "  已删除卷 ${PG_VOLUME}"
    fi
  else
    warn "Docker 引擎没有运行，容器没有动"
    failed=1
  fi
  if load_ports; then
    local port busy="" released
    for port in "${IDENTITY_PORT}" "${GATEWAY_PORT}" "${GATEWAY_TLS_PORT}" "${MODEL_PORT}" "${PG_PORT}" "${REDIS_PORT}"; do
      if port_busy "${port}"; then
        # Docker Desktop 在容器删除之后才异步释放本机映射。
        for released in 1 2 3 4 5; do sleep 1; port_busy "${port}" || break; done
        if port_busy "${port}"; then busy="${busy} ${port}"; fi
      fi
    done
    if [ -n "${busy}" ]; then warn "这些端口还有东西在听：${busy}"; failed=1; else info "端口都已释放"; fi
  fi
  if [ "${purge}" = 1 ] && [ "${failed}" = 0 ]; then
    rm -rf "${STATE}"
    info "已删除状态目录 ${STATE}"
  fi
  return "${failed}"
}

cmd_status() {
  local ok=0 name state
  load_ports || { info "还没有起过（没有 ${PORTS_FILE}）"; return 1; }
  endpoints
  for name in "${PG_CONTAINER}" "${REDIS_CONTAINER}"; do
    state="$(container_state "${name}")"
    info "容器 ${name}：${state}"
    [ "${state}" = running ] || ok=1
  done
  for name in mock-model platform gateway; do
    if process_alive "${name}"; then info "进程 ${name}：运行中（$(sed -n 1p "${RUN}/${name}.pid")）"; else info "进程 ${name}：没有运行"; ok=1; fi
  done
  probe() { # 说明 地址 期望
    local body
    body="$(curl --noproxy '*' -ks --max-time 3 "$2" 2>/dev/null || true)"
    case "${body}" in *"$3"*) info "  ${1}：正常（$2）" ;; *) info "  ${1}：没有响应（$2）"; ok=1 ;; esac
  }
  info "服务："
  probe "身份服务" "${ISSUER}.well-known/openid-configuration" '"issuer"'
  probe "平台宿主" "http://127.0.0.1:${IDENTITY_PORT}/readyz" "ready"
  probe "网关（HTTP）" "${GATEWAY}/readyz" "Healthy"
  probe "网关（HTTPS）" "${GATEWAY_TLS}/readyz" "Healthy"
  probe "假模型" "http://127.0.0.1:${MODEL_PORT}/healthz" '"ok":true'
  if [ -f "${STATE}/seed.json" ]; then info "种子数据：已做（账号与口令在 ${STATE}/accounts.json）"; else info "种子数据：还没有做"; ok=1; fi
  return "${ok}"
}

# AppHost 负责容器和进程的整个生命周期。子进程都在前台运行，日志和退出码直接交给 Aspire。
aspire_prepare() {
  local login_port
  login_port="$(cat "${HERE}/aspire/login-port")"
  if [ -n "${JX_DEVENV_IDENTITY_PORT:-}" ] && [ "${JX_DEVENV_IDENTITY_PORT}" != "${login_port}" ]; then
    die "Aspire 本机登录固定使用 127.0.0.1:${login_port}，请清除 JX_DEVENV_IDENTITY_PORT 后再启动"
  fi
  check_prerequisites
  kun_paths
  mkdir -p "${STATE}"
  printf '%s\n' "${instance}" > "${STATE}/instance"
  # 显式指定后，旧 ports.env 或端口冲突都不会把登录带到另一处。
  JX_DEVENV_IDENTITY_PORT="${login_port}" prepare_environment
}

aspire_service() {
  local action="$1" vault_migration_arg="" vault_args=()
  load_ports || die "还没有准备好本机环境，请先在仓库根运行 pnpm dev"
  endpoints
  kun_paths
  case "${action}" in
    aspire-pages)
      if [ ! -x "${REPO}/apps/console/node_modules/.bin/vite" ]; then
        (umask "${ORIGINAL_UMASK}" && cd "${REPO}" && pnpm install --frozen-lockfile)
      fi
      JX_DEVENV_BUILD_PAGES=1 prepare_pages ;;
    aspire-build)
      if [ "${JX_DEVENV_SKIP_PAGES:-0}" = 1 ]; then
        prepare_kun_build
      else
        if [ ! -x "${REPO}/apps/console/node_modules/.bin/vite" ]; then
          (umask "${ORIGINAL_UMASK}" && cd "${REPO}" && pnpm install --frozen-lockfile)
        fi
        # 身份服务开始接登录请求前，使用这次检出的源码构建它要托管的页面。
        JX_DEVENV_BUILD_PAGES=1 prepare_build
      fi ;;
    aspire-migrate)
      wait_containers
      create_roles
      run_platform_jobs "${JX_DEVENV_AUTO_SEED:-0}" ;;
    aspire-platform)
      platform_args
      cd "${STATE}"
      exec dotnet "${PLATFORM_DLL}" "${PLATFORM_ARGS[@]}" ;;
    aspire-gateway)
      gateway_args
      cd "${GATEWAY_DIR}"
      exec dotnet "${GATEWAY_DLL}" "${GATEWAY_ARGS[@]}" ;;
    aspire-ota)
      [ -n "${OTA_PORT:-}" ] && [ -n "${OTA_DLL:-}" ] || die "当前未检测到 OTA 软件市场后端工程"
      ota_args
      cd "${OTA_DIR}"
      exec dotnet "${OTA_DLL}" "${OTA_ARGS[@]}" ;;
  esac
}

command="${1:-}"
[ $# -gt 0 ] && shift
case "${command}" in
  up) cmd_up ;;
  aspire-prepare) aspire_prepare ;;
  aspire-pages|aspire-build|aspire-migrate|aspire-platform|aspire-gateway|aspire-ota) aspire_service "${command}" ;;
  down) cmd_down "$@" ;;
  status) cmd_status ;;
  env) cmd_env ;;
  desktop-endpoints)
    # 后台模式会在停止后保留端口。只把仍由本实例进程使用的地址交给桌面壳。
    if process_alive platform && process_alive gateway && load_ports; then
      endpoints
      printf '%s %s\n' "${ISSUER}" "${GATEWAY}"
    fi ;;
  *)
    sed -n '5,9p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
    [ -z "${command}" ] || exit 2
    ;;
esac
