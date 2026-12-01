# jx-sandbox 桌面与接管验证页

**已有**。基于 CubeSandbox 的单容器 XFCE 桌面，供人和 Agent 操作同一个 X 显示。浏览器默认只看，点「接管」后可以使用键盘、鼠标。屏幕下方显示「你正在控制」，点「我完成了」断开控制连接，以只看口令重新连接。应用菜单、窗口按钮和时钟位于 XFCE 底部面板。

## 本机启动

需要本机 Docker、Compose 和 Bash。桌面镜像的平台是 `linux/amd64`，Apple 芯片使用 Docker Desktop 的模拟。以下命令均在本目录执行。

```sh
docker build --platform linux/amd64 -t jx-sandbox-desktop:dev .
LANG=zh_CN.UTF-8 ./run-local.sh
```

启动脚本也会构建镜像，已有层会复用。镜像标签默认是 `dev`。多个检出同时验证时，可用 `JX_DESKTOP_TAG=review ./run-local.sh` 构建并启动独立标签。打开脚本打印的回环地址。默认由 Docker 分配空闲端口，可用 `VERIFY_PORT` 指定端口。屏幕默认 1280×800、24 位色深，可在启动时设置 `SCREEN_WIDTH`、`SCREEN_HEIGHT`、`SCREEN_DEPTH`。先试虚拟 Xorg，不能提供指定显示模式时退到 Xvfb。

桌面会话从普通用户可写的 `/home/user/workspace` 启动。菜单里的终端、Thunar 和容器内默认启动的命令共用这个目录。注销后 XFCE 会重新启动，容器和画面连接继续运行。

每次启动都会创建独立的 Compose 项目。脚本会打印桌面容器 ID 和本次专用的停止命令。记下容器 ID 作为下面命令里的 `DESKTOP_ID`。完成后按打印的命令运行 `docker compose -p <项目名> down -v`，移除两个容器、网络和口令卷。

## 本机验证

1. 打开验证页，点桌面应用菜单、按键，观察桌面保持原状。点「接管」，用底部菜单分别打开终端、Thunar 和 Chromium。在终端输入一行文字；点「我完成了」，重复操作应无效果。连续做三轮。用 Tab 可以聚焦验证页的按钮，Enter 或空格可以激活。
2. 在浏览器开发者工具的网络面板中清空记录，重新载入。开始时只应有 `POST /api/view`、静态资源与画面连接。点「接管」才会出现 `POST /api/takeover`。点「我完成了」后应重新出现 `POST /api/view` 和新的 WebSocket。口令响应禁止缓存，勿保存或分享含响应正文的网络记录。
3. 要独立核对服务端权限，可以在开发者工具控制台让同一 noVNC 客户端允许发送输入（下例），用只看口令与控制口令分别连接，重复同一键鼠动作，同时在容器观察指针位置和终端文字。首次验证从新开的只看页面做起。

```js
const { default: RFB } = await import('/novnc/core/rfb.js')
const target = document.createElement('div')
document.body.replaceChildren(target)
async function openDesktop(endpoint) {
  const response = await fetch(endpoint, { method: 'POST' })
  const client = new RFB(target, 'ws://' + location.host + '/websockify', {
    credentials: await response.json(),
  })
  client.viewOnly = false
  return client
}
const viewer = await openDesktop('/api/view')
```

在画布内发送键鼠，核对容器的结果。然后执行下面两行，连接成功后重复同一操作。

```js
viewer.disconnect()
const controller = await openDesktop('/api/takeover')
```

Agent 的命令直接在容器里执行。先打开终端，再把鼠标坐标换成终端输入区内的位置。

```sh
docker exec -u user -e DISPLAY=:0 "$DESKTOP_ID" xdotool mousemove 200 180 click 1
docker exec -u user -e DISPLAY=:0 "$DESKTOP_ID" xdotool type 'echo jx-sandbox'
docker exec -u user -e DISPLAY=:0 "$DESKTOP_ID" xdotool key Return
docker exec -u user -e DISPLAY=:0 "$DESKTOP_ID" xdotool getmouselocation
docker exec -u user -e DISPLAY=:0 "$DESKTOP_ID" scrot /tmp/jx-desktop.png
docker cp "$DESKTOP_ID:/tmp/jx-desktop.png" "${TMPDIR:-/tmp}/jx-desktop.png"
docker exec "$DESKTOP_ID" ss -ltn
docker exec "$DESKTOP_ID" stat -c '%a %U:%G' /run/jx-vnc/passwords
```

验证页服务的回归测试可在本机容器运行。

```sh
docker run --rm --platform linux/amd64 --network none -v "$PWD/verify:/verify:ro" node:24.22.3-bookworm-slim node --test /verify/server.test.mjs
```

## 端口与口令

| 位置 | 端口 | 用途 |
|---|---|---|
| 桌面容器内的回环地址 | 5900 | x11vnc。根据连接口令决定是否接受输入 |
| 桌面容器的 Docker 网络 | 6080、49983 | websockify 提供 noVNC 静态资源和画面，基础镜像的 envd 使用 49983 |
| 验证容器 | 6081 | Node 服务把网页、noVNC 模块和 WebSocket 放在同一来源，仅发布到宿主的 127.0.0.1 |

桌面启动时生成一对不同的随机口令，写入 root 专用的运行时文件。验证容器只读挂载口令卷，只接受本机页面同源的口令请求。验证页请求哪个角色，就新建对应的 VNC 连接。即使客户端允许发送输入，x11vnc 也会丢弃只看连接的键鼠事件。

**已知限制**。VNC 口令只认前 8 位，此处仅用来区分只看和控制。点「我完成了」会关闭这个页面的控制连接，但口令在本次桌面运行期间仍有效，已取得口令的人可以重新连接。外部门禁、每次接管轮换凭据，以及交接时暂停 Agent 输入，都在后续平台工作内。

桌面复制的文字会同步给已连接的客户端，包括只看客户端。桌面用户没有免密 sudo 权限，人和 Agent 所需的软件在镜像构建时安装。

Chromium 以普通桌面用户启动。本机 Docker 的默认权限禁止浏览器创建沙箱所需的命名空间，实际启动报 `Operation not permitted`。所以本地模板使用 `--no-sandbox`，Chromium 的子进程沙箱随之关闭。

## 组件与许可

| 组件 | 用途与许可 |
|---|---|
| CubeSandbox 示例、基础镜像及 envd | 示例和 CubeSandbox 代码按 Apache-2.0 发布。基础镜像内的 Ubuntu 包及第三方组件各有许可，见 [NOTICE](NOTICE.md) |
| XFCE、xfwm4、面板、xfce4-terminal、Thunar | 桌面、窗口、终端、文件管理器。各组件采用 GPL / LGPL 系列许可 |
| Greybird、Adwaita | GTK 和窗口主题、图标。Greybird 主体为 GPL-2.0-or-later 或 CC-BY-SA-3.0-or-later，Adwaita 主体为 CC-BY-SA-3.0 或 LGPL-3.0 |
| 虚拟 Xorg、dummy 驱动、Xvfb | 显示服务，主要为 MIT/X11 系列许可 |
| x11vnc、noVNC、websockify | VNC 服务主体为 GPL-2.0-or-later；网页客户端以 MPL-2.0 为主；WebSocket 桥接器以 LGPL-3.0 为主 |
| xdotool、scrot、xclip、wmctrl | 键鼠模拟、截图、剪贴板及窗口管理，主许可分别为 BSD-3-Clause、MIT-advertising、GPL-2.0-or-later、GPL-2.0-or-later |
| Noto CJK | 中文字体，SIL Open Font License 1.1 |
| Chromium | 浏览器，BSD-3-Clause 及各第三方组件许可。见 `chrome://credits` |
| Playwright 1.56.1 | Apache-2.0。构建阶段下载 Chromium 141.0.7390.37（revision 1194），最终桌面镜像仅复制浏览器 |
| Node.js | 验证页运行于独立的 Node 容器，仅使用内置模块。Node.js 采用 MIT 及其依赖各自的许可 |

要查看 Ubuntu 包内每个文件适用的声明，在容器中读取 `/usr/share/doc/<包名>/copyright`。镜像使用系统包提供 noVNC，工作区没有为验证页新增 pnpm 依赖。

## 规划

后续再接入对话里的电脑卡片、Agent 的交接工具和平台授权，处理接管期间的实例续期、凭据轮换、多用户协调及按角色隔离剪贴板，再到 CubeSandbox 上创建和验收模板。
