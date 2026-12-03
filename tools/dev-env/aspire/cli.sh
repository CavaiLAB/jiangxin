#!/usr/bin/env bash
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# Aspire 的控制面、Dashboard 和服务健康检查都走本机，即使开发机为外网配置了代理。
export NO_PROXY="localhost,127.0.0.1,::1,[::1],.localhost${NO_PROXY:+,${NO_PROXY}}${no_proxy:+,${no_proxy}}"
export no_proxy="${NO_PROXY}"
action="$1"
shift
exec dnx --yes Aspire.Cli@17.0.0 -- "${action}" --non-interactive --apphost "${here}/Jiangxin.AppHost.csproj" "$@"
