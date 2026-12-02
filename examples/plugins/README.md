# 插件样板

两个社区通行插件布局的样板插件，加上在本机把它们接进 DSH、驱动几轮对话并检查结果的脚本。

| 目录 | 是什么 |
|---|---|
| [`github/`](github/README.md) | 带登录的远程服务：GitHub 的远程 MCP 服务，加一个把问题整理成 issue 的技能 |
| [`excalidraw/`](excalidraw/README.md) | 不要登录、自托管的远程服务：开源的 Excalidraw MCP 服务，加一个画架构图和流程图的技能 |
| [`excalidraw/offline/`](excalidraw/offline/README.md) | 开源版 Excalidraw 不出网的构建：对上游的小补丁和构建脚本，界面打成不加载外部地址的单文件，字体由连接器提供 |
| `run-local.sh` | 在本机跑通整条链：导入、起服务、起 DSH Web 端、驱动对话、检查，见下文 |
| `check-local.mjs` | `run-local.sh` 的检查部分，按阶段调用 |
| `check-mcp-app.mjs` | `run-local.sh` 的 mcp-app 阶段：用无头 Chromium 进到对话里的界面框检查，按步骤调用 |
| `demo-mcp-app.sh` | 把整套起起来，在浏览器里亲眼看 Excalidraw 的图画在对话里，见「在浏览器里看图」 |
| `probe-mcp-app.mjs` | 绕开 DSH，直接对 MCP 服务发 JSON-RPC，看它带的界面在协议上长什么样 |
| [`mcp-app-observation.md`](mcp-app-observation.md) | 实测记录：开源版 Excalidraw 的 `create_view` 在 DSH 里是什么样子，装上 `@jx/mcp-apps` 以后又是什么样子 |

样板插件不是 Cordis 插件（产品的 Cordis 插件在 `plugins/`；照着学写 Cordis 插件，从同级的 [`hello-plugin/`](../hello-plugin/README.md) 起步），不进 pnpm 工作区，也不需要构建；这个目录里也不要放 `package.json`，不然根工作区的 `examples/*` 会把它当成一个包。它们是数据：由 [插件导入器](../../tools/plugin-import/README.md) 转成 DSH 能加载的技能目录和配置补丁。

## 布局

```text
<插件名>/
  .claude-plugin/plugin.json      清单：name、displayName、version、description、author、license
  .mcp.json                       远程服务：{ "mcpServers": { "<服务名>": { "type": "http", "url": "..." } } }
  skills/<技能名>/SKILL.md          技能：front matter 里写 name（和目录名一致）和 description，下面是正文
  skills/<技能名>/references/       技能用到的参考文件（可选）
  README.md                       给人看的说明（导入器不读）
```

`.mcp.json` 里不写令牌。要登录的服务在导入时用 `--credential` 指定凭据引用名，令牌放在 DSH 的凭据库里；地址因部署而异的服务用占位的示例域名，导入时用 `--url` 覆盖。

## 导入

```bash
node tools/plugin-import/import.mjs --out distribution/.dev/imported \
  --url excalidraw=http://127.0.0.1:3001/mcp \
  --credential github=JX_GITHUB_MCP_TOKEN \
  examples/plugins/github examples/plugins/excalidraw
JX_WEB_PORT=3181 JX_EXTRA_PATCHES="$PWD/distribution/.dev/imported/plugin-import.patch.yml" apps/web/start.sh
```

参数、规则、补丁怎么写和怎么放令牌，见 [tools/plugin-import/README.md](../../tools/plugin-import/README.md)。

## 在本机跑一遍

```bash
examples/plugins/run-local.sh
```

约两分半（前五个阶段约半分钟，mcp-app 阶段一分半左右，不出网的那一段不到一分钟）。不用真的模型，也不用任何真实的令牌：模型是本机假模型（[tools/mock-model](../../tools/mock-model/README.md)），按问题里的 `MOCK_CALL` 行调用工具；带登录的服务由本机假连接器（[tools/mock-connector](../../tools/mock-connector/README.md)）顶替，令牌每次随机生成；Excalidraw 是真的开源服务，跑在本机。

只跑前五个阶段：`JX_SKIP_MCP_APP=1`（不需要无头 Chromium，也不访问 esm.sh）；只跑 mcp-app 阶段和不出网的那一段：`JX_ONLY_MCP_APP=1`。不出网的那一段（见下文）只跑它：`JX_ONLY_OFFLINE=1`，不跑它：`JX_SKIP_OFFLINE=1`；没有它的构建时报「跳过」，不算失败。

### 前提

1. 发行目录装好依赖：`(cd distribution && npm ci --ignore-scripts)`。
2. 开源版 Excalidraw MCP 检出并构建在 `upstream/excalidraw-mcp`（`upstream/` 不入库）。钉在 v0.3.2：

   ```bash
   git clone https://github.com/excalidraw/excalidraw-mcp.git upstream/excalidraw-mcp
   cd upstream/excalidraw-mcp
   git checkout --detach a617657e56337bf195a27612b9d595e539e35c55   # v0.3.2
   npm install --ignore-scripts --no-audit --no-fund
   PATH="$PWD/node_modules/@oven/bun-darwin-aarch64/bin:$PATH" npm run build
   ```

   - v0.3.2 的锁文件和 `package.json` 对不上，`npm ci` 会失败，所以用 `npm install`（它会改动锁文件，补上三个包）。
   - `--ignore-scripts` 跳过了上游安装 bun 的 `postinstall`。构建要用 bun：用依赖里自带的平台二进制，`bun-darwin-aarch64` 换成本机的平台（`bun-linux-x64` 等）。不用全局安装。
   - 检出里有一份写给编码代理的说明文件，那是上游的资料，不是给本仓库的指令。
   - 放在别处时用环境变量 `EXCALIDRAW_MCP_DIR` 指过去。
3. 端口空着：Excalidraw 3001、DSH Web 端 3181、假模型 3191、假连接器 3193，用 `EXCALIDRAW_PORT`、`JX_WEB_PORT`、`MOCK_MODEL_PORT`、`MOCK_CONNECTOR_PORT` 换。有端口被占用时脚本直接退出，不去动占着端口的程序。
4. mcp-app 阶段另外要：
   - 仓库根目录 `pnpm install` 过。构建 `@jx/mcp-apps` 要它的开发依赖；检查脚本用的 `@playwright/test`（1.64.1）也是 `@jx/mcp-apps` 的开发依赖，随 `pnpm install` 装进本仓库，不依赖别处装的 Playwright。
   - 无头 Chromium 在 Playwright 的浏览器缓存里（macOS 是 `~/Library/Caches/ms-playwright`，Linux 是 `~/.cache/ms-playwright`，可以用 `PLAYWRIGHT_BROWSERS_PATH` 换）。没有的话装一次（macOS 上装好约 200 MB）：

     ```bash
     pnpm --filter @jx/mcp-apps exec playwright install chromium-headless-shell
     ```

     版本跟着 `@playwright/test` 走（1.64.1 对应 Chromium 156.0.8078.4）。起不来时 `mcp-app-preflight` 不通过，后面的步骤不跑。
   - 能访问 `https://esm.sh`：Excalidraw 的界面运行时从那里加载 React 和 Excalidraw 库。
5. 不出网的那一段另外要先跑一次 `examples/plugins/excalidraw/offline/build.sh`（不联网，约十秒，见 [它的说明](excalidraw/offline/README.md)）。

### 它做什么

1. 起开源版 Excalidraw（上游的入口监听所有网卡、没有参数可改，脚本用一段预加载代码把它限制在 `127.0.0.1`）、假连接器、假模型（`MOCK_MODEL_LOG_BODY=1`，日志里有工具定义和工具结果的全文）。
2. 绕开 DSH 直接探一次 Excalidraw 的界面资源（`probe-mcp-app.mjs`），结果写进 `mcp-app-probe.json`。
3. 导入两个样板插件和假连接器（`tools/mock-connector/plugin/`），Excalidraw 和假连接器的地址用 `--url` 指到本机，GitHub 和假连接器用 `--credential` 指定凭据引用名。
4. 按阶段检查（`check-local.mjs`）：

| 阶段 | 做什么 | 判断依据 |
|---|---|---|
| `config` | 叠上导入补丁前后各跑一次 `--dump-config` | 原有的行一行不差，只多出 `imported-*` 行；Web 预设原有的 `customSkillDirs` 和 MCP 管理器那一行没变 |
| `positive` | 先用凭据替身把假连接器的令牌放进凭据库，再起 DSH；一轮里依次调 `skill`、`read_me`、`create_view`、`whoami`，另一轮调 `list_mcp_resources`、`read_mcp_resource` | 假模型日志：技能目录里有两个导入的技能，工具列表里有 `skill`、Excalidraw 和假连接器的工具；`skill` 拿到技能正文，`read_me` 回了元素格式，`create_view` 回了检查点，`whoami` 回的令牌指纹和期望的一致。假连接器日志：令牌校验通过、指纹一致 |
| `no-credential` | 从凭据库删掉令牌，重启 DSH | 假连接器和 GitHub 的工具都不在工具列表里，假连接器一个请求都没收到；`skill` 和 `read_me` 照常 |
| `wrong-credential` | 运行中放进一个错的令牌 | DSH 去连了，假连接器回 401，工具仍不出现 |
| `credential-restored` | 运行中换回对的令牌 | 不用重启，`whoami` 就能用，令牌校验通过 |
| `github-401` | 只在 `JX_CHECK_GITHUB_401=1` 时跑，要联网：不带令牌请求 GitHub 的远程服务 | 应得 401 |

5. mcp-app 阶段（`check-mcp-app.mjs`）：构建 `@jx/mcp-apps`，复制成真实目录挂到 `distribution/.dev/plugins/mcp-apps/`；假连接器重启时挂上 MCP 界面夹具（`MOCK_CONNECTOR_APP_FIXTURE=1`），假模型重启时把入参分块写得慢一些（每块 64 个字符、隔 25 毫秒）；导入器改用 `--mcp-apps` 方式（服务交给 `@jx/mcp-apps` 登记，只放开 `https://esm.sh`，Excalidraw 禁掉 `export_to_excalidraw`、假连接器禁掉 `fixture_denied`，假连接器没声明 visibility 的 `echo` 点名放行给界面）；除了最后的 `panel`，各步的补丁都给 `@jx/mcp-apps` 那一行加上 `panel.autoOpen: false`（关掉右栏页签的自动打开：右栏再起一个实例的话，夹具调工具的次数、取字体的次数都会翻倍，和这几步记的数对不上）；DSH 用新的状态目录。各步：

| 步骤 | 做什么 | 判断依据 |
|---|---|---|
| `preflight` | 起一次无头 Chromium | 找得到 `@playwright/test`，浏览器起得来 |
| `config` | 叠上 `--mcp-apps` 方式的补丁前后各跑一次 `--dump-config` | 原有的行不变，只多出 `imported-skills` 和 `imported-mcp-apps` 两行，没有每个服务一行的 `dsh-mcp-client`；那一行带着凭据模板、放行和禁止名单、允许名单和右栏页签的设置，没有 frame 和 base-uri 两个键 |
| `main` | 浏览器打开 DSH，一轮里调 `create_view`、夹具的消息表（`2026-01-26` 和只有旧写法平铺键的 `2025-11-21` 各一遍）、一段很长的入参；一轮里用 18 种办法往「攻击者」地址走（导航、链接、表单、开窗、嵌子框、各种请求等），外加一个在首次加载以前就导航走的；一轮让假模型硬调只给界面调用的 `fixture_echo`；在 Excalidraw 的框里调 `export_to_excalidraw`、`save_checkpoint`、`read_checkpoint`；刷新页面再看历史 | 模型还在写入参时框就挂上了；框里有 svg、有「订单服务」；代理页和内框的 `window.origin` 都是 `"null"`，代理页的响应头有 CSP（`sandbox allow-scripts` 打头、只放开 esm.sh、`frame-src 'none'`）和 nosniff、no-store、no-referrer，内框用 srcdoc、带 `sandbox="allow-scripts"`；产生界面的那次调用还没有结果时，界面代调工具、读资源被拒（-32000）；消息表 23 行逐行符合预期；收到多次部分入参，最后一次是完整入参的前缀；模型的工具列表里没有只给界面调用的工具；禁止名单里的、只给模型的、同时给模型和界面或没声明又没点名的工具界面一次都没调成；八种导航（往外的被拦下以后内框又加载一次）由代理页报告、拆了框，`target="_parent"` 的链接和表单、`parent.location`、`top.location`（抛 SecurityError）、`window.open`（拿到 null）、嵌子框、`pushState`、各种请求都走不出去、框留着；「攻击者」地址一个请求都没收到，被导航走的文档和「攻击者」页面的消息一条都没被接受；首次加载以前就导航走的 15 秒后被关掉；硬调被拒、服务端没收到；`export_to_excalidraw` 被拒、没联系 excalidraw.com，声明成只给界面的 `save_checkpoint`、`read_checkpoint` 照常放行；界面发的消息和日志没有进模型的请求，日志进了 DSH 的输出；刷新以后历史里的图还在、结果仍是完整结果；关掉自动打开时右栏的「界面」页签没有自己打开，行上照样有「在右侧打开」 |
| `restart` | 重启 DSH，打开同一个会话 | 图还画得出来；夹具拿到的结果只有文字，没有 `structuredContent` |
| `waiting-credentials` | 运行中从凭据库删掉假连接器的令牌 | 目录里夹具的界面标成「在等凭据」，界面文档不下发；页面上是退路提示加文字结果，没有框；Excalidraw 不受影响 |
| `credentials-restored` | 运行中放回令牌 | 不用重启，夹具的界面又显示出来 |
| `timing` | 接着上一个 DSH：同一页里当场画两次、刷新后回放一次，记下从挂框到握手、到图画全各要多久 | 三次都画全了（只记数字，和不出网的构建对比用，数字见 [excalidraw/offline/](excalidraw/offline/README.md)） |
| `empty-allowlist` | 重新导入（不带 `--allow-domain`），重启 DSH，再画一次 | 页面上提示 excalidraw 的界面要 `https://esm.sh`、还没放开；CSP 里没有 esm.sh；15 秒后框被关掉；整个过程没有请求走到网络（往 esm.sh 的都在浏览器里被 CSP 拦下了） |
| `panel` | 重新导入（缺省配置，右栏页签自动打开），新的状态目录，起 DSH。同一个浏览器里：画一张图；调夹具的消息表和一段很长的入参；一轮里跑那 18 种往外走的办法和首次加载以前就导航走的，跑完以后用「在右侧打开」逐个放到右栏；把第一张图放回右栏；切到同一栏的新页签再切回来、收起再展开右栏、到另一个会话画一张再回来；收起右栏再调一次夹具，开一个新会话调一次夹具再回来，点「在右侧打开」，收起再展开，切到别的页签再调一次，关掉「界面」页签再调一次、再点「在右侧打开」；收起右栏、刷新；再开一个只调普通工具的会话，抄一份「界面」页签开着的布局给它、刷新。最后换一个 700px 宽的浏览器调一次夹具。截图存成结果目录里的 `mcp-app-panel-*.png` | 模型还在写入参时右栏的「界面」页签就自动打开、框挂上了，图画了出来；这一轮折叠以后对话里那一条收进了折叠块，右栏的图还在、看得见；页签标题是「excalidraw 的界面」，地址是 `sidebar://jx-mcp-apps`，都不带入参；右栏的外框属性、代理页的 CSP（一字不差）和源、内框的属性都和对话里那一条一样；夹具在右栏里握手内容一样、消息表 23 行逐行符合预期、拿到完整结果，当场也收到多次部分入参，有结果以前代调工具、读资源被拒，被拒的那几次没到服务端；18 种办法在右栏里的结果和对话里一样（八种导航拆框换提示，其余框留着，`parent.location`、`top.location` 抛 SecurityError，`window.open` 拿到 null，八种请求都试过），首次加载以前就导航走的同样 15 秒后被关掉，「攻击者」地址一个请求都没收到；历史里的图放回右栏画得出来；切页签、收起展开、换会话都没有重新加载（同一个框），另一个会话有它自己的页签；用户自己收起右栏以后这个会话的自动打开暂停（`data-auto-open="paused"`），新的调用不展开右栏、「界面」页签的内容和标题照样换成这一次，新会话的第一次调用照常自动打开，回来以后还暂停着；点「在右侧打开」、自己展开右栏看到这个页签以后恢复；右栏开着、切到别的页签时新的调用不把页签切回来，只换内容和标题；关掉「界面」页签以后新的调用不把它重新开出来，点「在右侧打开」又开出来；刷新以后右栏显示这个会话已加载的历史里最近的那一次，刷新以前暂停的会话不再暂停，另一个会话的图从历史里画得出来；没有带界面的调用时是一句空状态；700px 宽时不自动打开，对话里那一条照样显示界面 |

6. 不出网的那一段（`mcp-app-offline-*`）：连接器换成 `excalidraw/offline/build.sh` 构建的那一份（同一个端口），只导入 Excalidraw 的样板插件、不写禁止名单，查界面文件和连接器、看编辑器（全屏）在一个最小宿主里挂不挂得上，再在允许名单为空和只放开连接器地址两种情况下画图，浏览器往回环地址以外的请求一律掐掉并计数。各步做什么、看什么，见 [excalidraw/offline/](excalidraw/offline/README.md)「在本机验证」。

最后查一遍：假连接器的令牌除了凭据库（`.credentials.yaml`），在状态目录、日志、结果里都找不到（`token-scan`）。

结果在 `distribution/.dev/plugin-sample/results/`（每个阶段一份 JSON：检查项和观察到的事实），日志在同目录的 `logs/`，假模型和假连接器的请求日志在 `tools/mock-model/.dev/plugin-sample-requests.jsonl`、`tools/mock-connector/.dev/plugin-sample-requests.jsonl`。DSH 的状态目录、工作目录和临时目录都在 `distribution/.dev/plugin-sample/` 下，每次运行开头整个清掉。退出码：全部通过是 0，有没通过的是 1，前提不满足是 2。

几条约定：

- 起的进程都记下进程号，结束时（包括中途出错、按 Ctrl-C）只按记下的进程号停。
- 假连接器的令牌只放在脚本的变量里，交给假连接器和凭据替身，不导出给 DSH，也不进日志和结果（结果里只有令牌的指纹）。启动 DSH 时去掉和凭据引用名同名的环境变量，免得 DSH 绕过凭据库直接从环境里拿到令牌。
- DSH 打印的访问地址带着这个进程的令牌，进程停了以后从日志里抹掉。
- GitHub 那一路只做到补丁生成正确；可选的 `github-401` 也不带任何令牌。

实测（2026-12-02，DSH 0.2.2-rc.5，Excalidraw MCP v0.3.2，无头 Chromium 156.0.8078.4）：全部阶段都通过，包括不出网的那一段；在 `LANG=zh_CN.UTF-8` 下跑的。

## 在浏览器里看图

```bash
examples/plugins/demo-mcp-app.sh
```

前提同上面的第 1、2、3 条，再加仓库根目录 `pnpm install` 过、能访问 `https://esm.sh`（不需要无头 Chromium）。要用普通浏览器（Chrome、Edge、Safari 等）看：有的桌面应用自带的浏览器面板不让页面里的子框加载，在那里面只会看到「界面没有在 15 秒内启动」的提示。脚本构建 `@jx/mcp-apps` 并挂上，后台起 Excalidraw 和假模型，用 `--mcp-apps` 方式导入 Excalidraw 的样板插件，DSH Web 端的输出直接打在这个终端里。状态目录是 `distribution/.dev/mcp-app-demo/`，每次启动清空。

1. 打开 DSH 打印的 `http://127.0.0.1:3181/?token=…`（第一次会有一个「预览版说明」，点「继续」）。
2. 在输入框里发这一行：

   ```text
   MOCK_CALL mcp__excalidraw__create_view @order-architecture
   ```

   `@order-architecture` 是假模型的参数文件（脚本生成，内容是「订单系统架构」那张图的元素）。输入框会把它显示成一个提及，发出去的文字不变。假模型一段一段写出入参（每块 32 个字节、隔 120 毫秒，整轮十几秒），对话里那一条工具调用就是 Excalidraw 的界面，看得到图画出来的过程。
   右栏的「界面」页签同时自动打开，同样看得到画的过程（窗口要宽于 768px；窄了不自动开，可以点那一条标题右边的「在右侧打开」）。在这个会话里自己收起过右栏或关掉过这个页签以后，新的调用不再自动打开，点「在右侧打开」或者自己展开右栏、切回这个页签以后恢复。
3. 这一轮结束后 DSH 会把它折叠起来，对话里只剩一段文字，右栏的图还在。点「已完成，用时 N 秒」，再点「已调用工具」，对话里那一条也还在。刷新页面再从侧栏打开会话，两处都还画得出来。

截图给别人看：浏览器窗口开到 1280 像素宽左右，发完上面那一行，等这一轮结束、对话折叠以后截一张（右栏的图和折叠起来的对话在同一屏）；模型还在写入参的时候再截一张，看得到两边一起画。

Ctrl+C 退出，脚本按记下的进程号停掉 DSH、Excalidraw 和假模型。端口用 `EXCALIDRAW_PORT`、`JX_WEB_PORT`、`MOCK_MODEL_PORT` 换。
