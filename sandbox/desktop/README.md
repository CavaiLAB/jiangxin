# jx-sandbox 桌面与接管验证页

**已有**。基于 CubeSandbox 的单容器 XFCE 桌面，供人和 Agent 操作同一个 X 显示。浏览器默认只看。顶部的「接管桌面」允许使用键盘和鼠标，「交还桌面」断开控制连接并以只看口令重新连接。工具栏还可切换原始像素与全屏。应用菜单、窗口按钮和时钟位于 XFCE 底部面板。

## 首版工作桌面

`workstation` 是带办公、开发和媒体工具的工作桌面构建目标。它使用原创银灰壁纸和浅色应用窗口，底部为窄深色面板。分组应用菜单及 Google Chrome、工作区文件、终端和 LibreOffice 常用入口集中在面板中间，时钟位于右侧。`desktop` 和 `office` 适用于只需要桌面底座或办公能力的场景。

在 `sandbox/desktop` 目录运行。

```sh
JX_DESKTOP_TARGET=workstation LANG=zh_CN.UTF-8 ./run-local.sh
```

打开脚本打印的地址。点「接管桌面」，从底部面板可启动正式的 Google Chrome 稳定版和其他应用。工作桌面使用 Docker 的普通网络，可以访问公网 HTTPS 网站。Chrome 首次启动会由操作者审阅 Google 服务条款。验证页仅发布到本机回环地址。从面板打开的文件管理器与终端默认进入 `/home/user/workspace`。终端里的 `python3` 使用包含文档和数据包的环境，Node.js 等开发工具也已加入 PATH。

点「全屏」扩大桌面。全屏时验证页工具栏移至底部，点工具栏右侧的「退出全屏」或按 Esc 恢复。浏览器不允许原生全屏时，页面会展开至可用区域。接管状态下退出会把键盘焦点交回桌面。点「原始大小」按桌面的实际像素显示，再次点击恢复自适应。

| 用途 | 随镜像安装 |
| --- | --- |
| 桌面 | XFCE、Thunar 与批量重命名、Google Chrome 稳定版、Xfce Terminal、Plank、picom、xdotool、wmctrl、scrot、xclip |
| 办公与 PDF | LibreOffice 启动中心、Writer、Calc、Impress、Draw、Poppler、`jx-office`、Pillow、openpyxl、XlsxWriter、python-docx、python-pptx |
| 文档解析与数据 | MarkItDown、Mammoth、markdownify、Magika、Pandas、NumPy、Python 的 SQLite 和 Redis 客户端、PostgreSQL 客户端 |
| 音视频与字体 | FFmpeg、ffprobe、ffplay、PulseAudio 客户端、FontTools、Noto CJK |
| 开发 | Git、GitHub CLI、GCC、Binutils、Go、Rust／Cargo、Python／pip／uv、Node.js／npm／Corepack／pnpm、Bun、tmux、ripgrep、jq、zip、unzip |

Node.js 版本及校验值在 [Dockerfile](Dockerfile)，JavaScript 工具版本和校验值在 [npm 锁文件](workstation/package-lock.json)，Python 版本和 wheel 校验值在 [Python 锁文件](workstation/requirements.txt)及[办公锁文件](samples/office/requirements.txt)。系统软件随 Ubuntu 22.04 软件源取当前软件包版本。可在已启动的容器中用 `dpkg-query -W`、`python -m pip list` 和各命令的 `--version` 核对。

在已有 `workstation` 镜像上，可进行完全断网的命令与样例检查：

```sh
docker run --rm --platform linux/amd64 --network none --user user \
  -v "$PWD/workstation/check.sh:/tmp/jx-check.sh:ro" \
  --entrypoint bash jx-sandbox-desktop:workstation-dev /tmp/jx-check.sh
```

工作桌面默认用简体中文。镜像安装了 XFCE 和 LibreOffice 的中文翻译，Chrome 使用自带的中文资源。需要英文界面时，用 `JX_DESKTOP_LANG=en_US.UTF-8 JX_DESKTOP_TARGET=workstation ./run-local.sh` 启动。

对应的图形流程沿用下文的本机验证。用 Compose 直接启动工作桌面时，叠加 `compose.workstation.yaml`。它使 Chrome 的用户命名空间沙箱可用。下面两条命令分别用于公网浏览与本机离线验证。

```sh
JX_DESKTOP_TAG=workstation-dev docker compose -f compose.yaml -f compose.workstation.yaml up -d --wait
JX_DESKTOP_TAG=workstation-dev docker compose -f compose.yaml -f compose.workstation.yaml -f compose.office-offline.yaml up -d --wait
```

Google Chrome 由 [Google 官方签名 APT 仓库](https://www.google.com/linuxrepositories/)安装，浏览器本身的沙箱保持启用。可在 Chrome 打开 `chrome://sandbox` 核对命名空间及 Seccomp-BPF 状态。需要更新 Chrome 时，先在本目录重新构建 `workstation` 镜像，使用 `docker build --no-cache-filter workstation --platform linux/amd64 --target workstation -t jx-sandbox-desktop:workstation-dev .`，再以新镜像创建实例。

## CubeSandbox 中的工作桌面

`cube-workstation` 构建目标把工作桌面和接管验证页放进同一个镜像。运行时由 Xfce、noVNC 和验证页共享一个 CubeSandbox 实例。健康检查通过后，模板即可用来创建桌面。以下命令在本目录运行。镜像需先用 CubeSandbox 节点能访问的 OCI 地址发布。

```sh
docker build --platform linux/amd64 --target cube-workstation -t jx-sandbox:v1 .
cubemastercli tpl create-from-image --alias jx-sandbox --image "$JX_CUBE_IMAGE" \
  --expose-port 6081 --expose-port 49983 --probe 6081 --probe-path /health \
  --cpu 4000 --memory 4096 --writable-layer-size 5Gi --allow-internet-access
```

桌面仅通过私有流量令牌访问。由有权限的操作者把 CubeAPI 和 CubeProxy 的 HTTP 监听转发到本机 `55111` 和 `55112`，然后创建独立桌面实例并启动本机代理。

```sh
jx_preview_dir=$(mktemp -d)
python3 -m venv "${jx_preview_dir}/venv"
"${jx_preview_dir}/venv/bin/pip" install 'cubesandbox==0.8.0'
"${jx_preview_dir}/venv/bin/python" cube/create-preview.py "${jx_preview_dir}/viewer.json"
node cube/open-preview.mjs "${jx_preview_dir}/viewer.json"
```

打开 [本机接管页](http://127.0.0.1:55110/)。工具栏初始为「仅查看」，可以全屏或接管远程操作。验证页口令在实例创建后设置，接入配置仅保存在操作者拥有的本机文件中。接入配置也可用于重新打开同一实例的本机代理。

### 在 DSH 桌面版查看

使用已有的桌面插件，在 DSH 右栏添加「Jx-sandbox」标签页。标签页加载同一个 CubeSandbox 实例的专用本机入口。

```sh
node cube/open-preview.mjs "${jx_preview_dir}/viewer.json" 55115 --dsh
```

专用入口允许 DSH 桌面外壳 `dsh-app://app` 嵌入验证页，标签页需启用 iframe 的全屏权限。CubeSandbox 流量令牌与实例口令仍由本机代理提供。可从 DSH 右栏工具栏放大显示，也可在沙箱画面内切换全屏。

### 在 Jx-Sandbox 内运行 DSH 并应用平台默认插件策略

当把 `distribution/` 一并挂入或打入 `Jx-Sandbox` 工作桌面容器（默认路径 `/opt/jx/distribution`）时，可使用 [start-dsh-in-sandbox.sh](start-dsh-in-sandbox.sh) 免用户配置直接拉起 DSH Web 工作台（默认监听 `127.0.0.1:3180`，工作区 `/home/user/workspace`）：

```sh
JX_MODEL_BASE_URL="https://<平台域名>/api/models/v1" \
JX_MODEL_TICKET_FILE="/run/instance/model-ticket" \
./start-dsh-in-sandbox.sh
```

启动器在进入 `jx-preflight` 之前自动请求平台的 `/api/models/dsh-runtime/effective` 接口，核对当前 DSH 版本与最低兼容版本，并将管理端「智能中心 -> DSH 运行时与插件」配置的默认插件启停与参数补丁写入沙箱状态目录叠加生效（包括默认启用的 `@jx/user-profile` 个人资料面板与 `@jx/context-insights` 上下文洞察面板），无需终端用户在沙箱内手动安装或配置插件。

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

1. 打开验证页，点桌面应用菜单、按键，观察桌面保持原状。点「接管桌面」，用底部菜单分别打开终端、Thunar 和 Chromium。在终端输入一行文字；点「交还桌面」，重复操作应无效果。连续做三轮。用 Tab 可以聚焦验证页的按钮，Enter 或空格可以激活。
2. 在浏览器开发者工具的网络面板中清空记录，重新载入。开始时只应有 `POST /api/view`、静态资源与画面连接。点「接管桌面」才会出现 `POST /api/takeover`。点「交还桌面」后应重新出现 `POST /api/view` 和新的 WebSocket。口令响应禁止缓存，勿保存或分享含响应正文的网络记录。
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
docker run --rm --network none -v "$PWD/verify:/verify:ro" node:24.22.3-bookworm-slim node --test /verify/server.test.mjs
```

## 办公与 PDF

**已有**。可选的 `office` 构建目标在桌面上增加 LibreOffice Calc、Writer、Impress、Poppler 和生成 Office 文件的 Python 库。缺省构建目标仍是 `desktop`。版本、来源和许可见[办公目标新增软件](samples/office/software.md)。

### 构建与启动

在本目录运行。第一条只构建办公镜像，第二条构建并启动带验证页的办公桌面。

```sh
docker build --platform linux/amd64 --target office -t jx-sandbox-desktop:office-dev .
JX_DESKTOP_TARGET=office LANG=zh_CN.UTF-8 ./run-local.sh
```

要在断网桌面上验证整个人机流程，先让办公镜像和验证页的 Node 镜像就绪，再使用离线 Compose 配置启动独立项目。桌面只加入 Docker 内部网络，验证页同时连接内部网络和本机回环端口。打开打印出的地址，把桌面容器 ID 留给下文的命令。

```sh
office_project="jx-office-$(date +%s)-$$"
office_compose() {
  JX_DESKTOP_TAG=office-dev docker compose -p "$office_project" \
    -f compose.yaml -f compose.office-offline.yaml "$@"
}
office_compose up -d --wait
DESKTOP_ID=$(office_compose ps -q desktop)
office_compose port verify 6081
```

### 生成、导出与读回

`jx-office` 在办公容器中运行。相对路径以当前目录为准，输出目录须已存在。

| 命令 | 输入与结果 |
|---|---|
| `jx-office generate <xlsx\|docx\|pptx> <输出文件>` | 生成对应格式的可编辑中文样例，输出文件的扩展名须与格式一致 |
| `jx-office export <源文件> <输出.pdf>` | 用 LibreOffice 无界面打开 XLSX、DOCX 或 PPTX，重算表格公式后导出 PDF。每次使用独立的临时配置和缓存目录 |
| `jx-office inspect <文件.pdf>` | 用 Poppler 在标准输出打印 `pages: <页数>`，随后按页面布局打印 UTF-8 正文 |

成功的退出码为 `0`。参数、格式选项或扩展名错误返回 `2`。读写、转换或 PDF 提取失败返回 `1`。生成和导出成功时打印产物路径，成功后才替换同名目标文件。

本镜像的 LibreOffice 在导出时会向标准错误输出 `failed to launch javaldx`。三个样例都能在该提示出现后成功导出。调用方应检查 `jx-office export` 的退出码。

下面的命令以普通桌面用户运行。Agent 的工作目录为 `/home/user/workspace`，从桌面菜单打开的 Thunar 和终端也从这里开始。打开同目录下的文件即可在桌面与命令行之间交接。

```sh
docker exec -i -u user "$DESKTOP_ID" sh -e <<'SH'
jx-office generate xlsx ledger.xlsx
jx-office export ledger.xlsx ledger.pdf
jx-office inspect ledger.pdf
jx-office generate docx handover.docx
jx-office export handover.docx handover.pdf
jx-office inspect handover.pdf
jx-office generate pptx briefing.pptx
jx-office export briefing.pptx briefing.pdf
jx-office inspect briefing.pdf
SH
```

只验上述命令时，也可以在本机启动一次性容器，完全关闭容器网络。三个样例都在这次调用中生成、导出并读回。

```sh
docker run --rm --pull=never --network none --platform linux/amd64 --user user \
  --entrypoint sh jx-sandbox-desktop:office-dev -ec '
    for kind in xlsx docx pptx; do
      jx-office generate "$kind" "sample.$kind"
      jx-office export "sample.$kind" "$kind.pdf"
      jx-office inspect "$kind.pdf"
    done'
```

要回归公式重算、可编辑文件和转换错误时的退出码，可在同一镜像中只读挂入测试文件运行。

```sh
docker run --rm --pull never --network none --platform linux/amd64 -u user \
  -v "$PWD/samples/office/test_office.py:/tmp/test_office.py:ro" \
  --entrypoint /opt/jx-office/bin/python jx-sandbox-desktop:office-dev /tmp/test_office.py -v
```

### 在同一张台账上接管与交还

1. 初次读回的 `ledger.pdf` 为 1 页，数量是 12 和 30，合计为 **42**。XLSX 的 B5 保存公式 `=SUM(B3:B4)`，生成时公式结果缓存为空。导出时由 Calc 计算，无须先在桌面里打开它。
2. 在验证页点「接管桌面」，在 Thunar 中打开 `ledger.xlsx`。用 Calc 把 B4 从 30 改成 31，按 Ctrl+S，出现格式确认时继续使用 XLSX。点「交还桌面」交还桌面。
3. 重新执行下列命令。保存成功后，读回的 PDF 仍为 1 页，合计为 **43**。

```sh
docker exec -u user "$DESKTOP_ID" jx-office export ledger.xlsx ledger.pdf
docker exec -u user "$DESKTOP_ID" jx-office inspect ledger.pdf
```

Calc 持有 `.~lock.ledger.xlsx#` 时也能导出。已在桌面上将 B4 改为 31 并按回车，此时尚未保存；独立导出的 PDF 读回第二批 **30**、合计 **42**。按 Ctrl+S、选择「Use Excel 2007-365 Format」后，保持 Calc 和文件打开并交还桌面。再次导出同一份 `ledger.xlsx`，PDF 读回第二批 **31**、合计 **43**，B5 仍为 `=SUM(B3:B4)`。因此，交还前须保存要交付的修改；导出读取磁盘上的版本。

**已知限制**。本镜像未安装中文输入法。接管样例使用数字键改数，中文由源文件写入。导出只读取已保存的版本。

文字、演示样例各导出 1 页，读回标题分别为「生产交接记录」和「生产进度简报」。可在桌面容器用下面的命令核对字体和首页图像。本次抽查两份 PDF 的 Noto CJK 字体均已嵌入，首页中文标题和正文可辨。

```sh
docker exec -i -u user "$DESKTOP_ID" sh -e <<'SH'
for name in handover briefing; do
  pdffonts "$name.pdf"
  pdftoppm -f 1 -l 1 -singlefile -r 110 -png "$name.pdf" "$name"
done
SH
```

需要留存的文件可在停止容器前用 `docker cp "$DESKTOP_ID:/home/user/workspace/ledger.pdf" .` 复制出来。离线项目用 `office_compose down -v` 停止。通过启动脚本起的项目使用脚本打印的停止命令。

## 端口与口令

| 位置 | 端口 | 用途 |
|---|---|---|
| 桌面容器内的回环地址 | 5900 | x11vnc。根据连接口令决定是否接受输入 |
| 桌面容器的 Docker 网络 | 6080、49983 | websockify 提供 noVNC 静态资源和画面，基础镜像的 envd 使用 49983 |
| 验证容器 | 6081 | Node 服务把网页、noVNC 模块和 WebSocket 放在同一来源，仅发布到宿主的 127.0.0.1 |

桌面启动时生成一对不同的随机口令，写入 root 专用的运行时文件。验证容器只读挂载口令卷，只接受本机页面同源的口令请求。验证页请求哪个角色，就新建对应的 VNC 连接。即使客户端允许发送输入，x11vnc 也会丢弃只看连接的键鼠事件。

**已知限制**。VNC 口令只认前 8 位，此处仅用来区分只看和控制。点「交还桌面」会关闭这个页面的控制连接，但口令在本次桌面运行期间仍有效，已取得口令的人可以重新连接。外部门禁、每次接管轮换凭据，以及交接时暂停 Agent 输入，都在后续平台工作内。

桌面复制的文字会同步给已连接的客户端，包括只看客户端。桌面用户没有免密 sudo 权限，人和 Agent 所需的软件在镜像构建时安装。

`desktop` 和 `office` 的 Chromium 以普通桌面用户启动。本机 Docker 的默认权限禁止浏览器创建沙箱所需的命名空间，实际启动报 `Operation not permitted`。所以本地模板使用 `--no-sandbox`，Chromium 的子进程沙箱随之关闭。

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
| Chromium 与 Google Chrome | 桌面底座使用 Chromium（BSD-3-Clause 及各第三方组件许可）。工作桌面安装 Google 官方 Chrome 稳定版。浏览器的第三方许可见 `chrome://credits` |
| Playwright 1.56.1 | Apache-2.0。构建阶段下载 Chromium 141.0.7390.37（revision 1194），最终桌面镜像仅复制浏览器 |
| 办公目标（可选） | LibreOffice、Poppler 和生成文档的 Python 库，版本及许可见[办公目标新增软件](samples/office/software.md) |
| 工作桌面 | 系统包的来源和版权见 Ubuntu 包附带的 `/usr/share/doc/<包名>/copyright`。npm 工具的包目录和 Python 包的 `.dist-info` 可查看各自的许可证 |
| Node.js | 验证页仅使用 Node.js 内置模块。本机 Compose 用独立服务运行验证页，CubeSandbox 用桌面镜像附带的 Node.js。Node.js 采用 MIT 及其依赖各自的许可 |

要查看 Ubuntu 包内每个文件适用的声明，在容器中读取 `/usr/share/doc/<包名>/copyright`。镜像使用系统包提供 noVNC，工作区没有为验证页新增 pnpm 依赖。

## 规划

办公软件是否进入缺省桌面，待产品负责人根据镜像体积、启动时间和闲置内存确定。

后续再接入对话里的电脑卡片、Agent 的交接工具和平台授权，处理接管期间的实例续期、凭据轮换、多用户协调及按角色隔离剪贴板。
