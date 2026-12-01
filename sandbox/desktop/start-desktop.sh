#!/usr/bin/env bash
# 改自 TencentCloud/CubeSandbox v0.8.0 的 examples/ubuntu-desktop，有改动。
# Apache-2.0，Copyright (C) 2026 Tencent
set -euo pipefail
for n in "${SCREEN_WIDTH}" "${SCREEN_HEIGHT}" "${SCREEN_DEPTH}"; do
    [[ "${n}" =~ ^[1-9][0-9]*$ ]] || { echo "屏幕参数必须是正整数" >&2; exit 1; }
done

pids=()
session_pid=
cleanup() {
    trap - EXIT
    for pid in "${pids[@]}"; do kill "${pid}" 2>/dev/null || true; done
    if [[ -n "${session_pid}" ]]; then kill "${session_pid}" 2>/dev/null || true; fi
    wait || true
}
trap cleanup EXIT
trap 'exit 0' TERM INT HUP

# 生成两个不同的 8 字符口令。恰好两行时，x11vnc 将第二行解释为只看口令。
install -d -m 700 /run/jx-vnc
python3 - <<'PY'
from pathlib import Path
import os
import secrets
import string

os.umask(0o077)
alphabet = string.ascii_letters + string.digits
def password():
    return ''.join(secrets.choice(alphabet) for _ in range(8))

control = password()
view = password()
while view == control:
    view = password()
temp = Path('/run/jx-vnc/passwords.next')
temp.write_text(f'{control}\n{view}\n')
temp.replace('/run/jx-vnc/passwords')
PY

install -d -m 1777 /tmp/.X11-unix
install -d -o user -g user -m 700 /run/jx-session
rm -f /tmp/.X0-lock /tmp/.X11-unix/X0
wait_for_display() {
    local pid="$1"
    for ((i=0; i<50; i++)); do
        kill -0 "${pid}" 2>/dev/null || return 1
        if xdpyinfo 2>/dev/null | awk -v size="${SCREEN_WIDTH}x${SCREEN_HEIGHT}" \
            -v depth="${SCREEN_DEPTH}" '
                /dimensions:/ { matches_size = ($2 == size) }
                /depth of root window:/ { matches_depth = ($5 == depth) }
                END { exit !(matches_size && matches_depth) }
            '; then return 0; fi
        sleep 0.2
    done
    return 1
}

# 按启动参数生成显示模式，避免 Xorg 悄悄采用别的分辨率。
mode="$(cvt "${SCREEN_WIDTH}" "${SCREEN_HEIGHT}" | awk '/^Modeline /')"
name="$(cut -d '"' -f 2 <<<"${mode}")"
sed -e "s/@MODELINE@/${mode}/" -e "s/@MODE@/${name}/" -e "s/@DEPTH@/${SCREEN_DEPTH}/g" \
    /etc/X11/jx-xorg.conf.in >/etc/X11/jx-xorg.conf
Xorg :0 -config /etc/X11/jx-xorg.conf -noreset -nolisten tcp -novtswitch >/var/log/jx-xorg.log 2>&1 &
display_pid=$!
pids+=("${display_pid}")
if ! wait_for_display "${display_pid}"; then
    echo "虚拟 Xorg 未提供指定的屏幕，改用 Xvfb。" >&2
    kill "${display_pid}" 2>/dev/null || true
    wait "${display_pid}" 2>/dev/null || true
    pids=()
    rm -f /tmp/.X0-lock /tmp/.X11-unix/X0
    Xvfb :0 -screen 0 "${SCREEN_WIDTH}x${SCREEN_HEIGHT}x${SCREEN_DEPTH}" -nolisten tcp &
    pids+=("$!")
    wait_for_display "${pids[0]}" || { echo "Xvfb 未就绪" >&2; exit 1; }
fi

dbus-uuidgen --ensure
install -d /run/dbus
rm -f /run/dbus/pid /run/dbus/system_bus_socket
dbus-daemon --system --nofork --nopidfile &
pids+=("$!")
xhost +SI:localuser:user >/dev/null
cd /home/user/workspace
start_session() {
    sudo -H -u user env DISPLAY=:0 XDG_RUNTIME_DIR=/run/jx-session \
        XDG_CURRENT_DESKTOP=XFCE XDG_SESSION_TYPE=x11 LIBGL_ALWAYS_SOFTWARE=1 \
        dbus-run-session -- startxfce4 &
    session_pid=$!
}
start_session

# noVNC 开放前，等到桌面的面板实际出现。
wait_for_panel() {
    for ((i=0; i<120; i++)); do
        if xdotool search --onlyvisible --class xfce4-panel >/dev/null 2>&1; then return 0; fi
        sleep 0.5
    done
    return 1
}
wait_for_panel || { echo "XFCE 面板未就绪" >&2; exit 1; }
x11vnc -display :0 -rfbport 5900 -listen 127.0.0.1 -noipv6 -rfbportv6 0 -forever -shared \
    -passwdfile /run/jx-vnc/passwords -noremote -noxdamage -o /var/log/x11vnc.log &
pids+=("$!")
vnc_is_local() {
    [[ "$(ss -H -ltn 'sport = :5900' | awk '{print $4}')" == 127.0.0.1:5900 ]]
}
for ((i=0; i<40; i++)); do
    if vnc_is_local; then break; fi
    sleep 0.25
done
vnc_is_local || { echo "x11vnc 未仅在回环地址就绪" >&2; exit 1; }
websockify --web=/usr/share/novnc 6080 127.0.0.1:5900 &
pids+=("$!")
# 注销仅结束用户会话；其余服务结束时由 EXIT 清理整个桌面。
while :; do
    for pid in "${pids[@]}"; do kill -0 "${pid}" 2>/dev/null || exit 1; done
    if kill -0 "${session_pid}" 2>/dev/null; then
        status=0
        wait -n -p stopped_pid || status=$?
        [[ "${stopped_pid:-}" == "${session_pid}" ]] || exit "${status}"
    fi
    session_pid=
    sleep 1
    start_session
done
