# @jx/mcp-apps

在 DSH 的对话里显示 MCP 服务带的界面（MCP Apps 规范，认 `2026-01-26` 和 `2025-11-21` 两个版本）。模型调用一个带界面的工具时，对话里这一条工具调用显示成服务提供的界面。例子：Excalidraw 的 `create_view` 直接在对话里显示画出来的图，模型还在写入参时就能看到图一点点画出来。DSH 做完一轮会把这一轮折叠起来，所以右栏另有一个「界面」页签，一直显示这个会话最近一次带界面的调用（试做，见「右栏的「界面」页签」）。

- **宿主一半**（`src/index.ts`、`src/host/`）：替配置里的服务向 DSH 登记；用同一份条目另建一条声明了界面能力的「界面用的连接」，拉带 `_meta` 的工具列表、读界面资源、替界面调工具；不让模型碰只给界面调用的工具；跟着 DSH 的工具管线记下带界面的调用走到了哪一步；截下带界面的工具的完整结果；开六条路由给浏览器一半。
- **浏览器一半**（`src/client/`）：在 DSH 的工具调用插槽 `tool.call.toolview` 里，按工具名给每个带界面的工具注册一个视图。标题行和通用的工具行一个样子，下面是界面框（代理页里再套一层放界面的内框）；显示不了时是一条退路提示加这次调用的文字结果。和界面之间的消息桥（`src/client/bridge.ts`）按规范自己写了最小的一套，官方的定义只在测试里拿来核对。DSH 的右栏在时，再登记一个「界面」页签（`src/client/PanelTab.tsx`、`src/client/panel.ts`），里面用的是同一个界面框。

对应 DSH 版本：`0.2.2-rc.5`（`engines.dsh` 钉死）。

**现状**：这一轮只进根 pnpm 工作区，在本机挂载试用，**不进发行目录**。隔离的实测只在 Chromium 里做过，见「已知的限制」。

## 托管工作区

托管 DSH 可以调用运维登记的模型工具，交互界面暂未启用。这个插件通过通用 MCP 管理器登记服务，并再建一条连接，供浏览器界面读取资源和代调工具。托管实例关闭了可写的服务登记，门户目前只开放模型工具，界面专用工具和资源清单都在该范围之外。

托管接入需要一份由部署控制的只读服务清单，以及经门户按当前成员、连接器、界面资源和允许的工具逐项核验的界面入口。接入时还要验证两个成员的资源和代调互相隔离，再开放浏览器界面。当前模型工具的部署方法见[工作区服务说明](../../services/workspace/README.md#托管实例的连接器)。

## 已有和规划

| | 已有 | 规划（这一轮不做） |
|---|---|---|
| 显示 | 对话里行内显示；当场看得到模型写入参的过程（部分入参）；刷新、重启以后历史里照样显示。右栏的「界面」页签显示这个会话最近一次带界面的调用（试做），和对话里那一条是两个各自独立的实例；用户自己收起右栏或关掉页签以后，这个会话不再自动打开 | 全屏、画中画；有状态的界面同一时刻只在一处显示（对话里和右栏不同时各开一个实例，接第一个有状态的连接器以前做） |
| 界面能做的 | 产生界面的那次调用有了成功的结果以后：调同一个服务里允许界面调用的工具、读同一个服务的资源（放开了 frame 域名的界面只能显示，这两样都不行）；随时能报尺寸、记日志 | 往对话里发消息、更新模型的上下文、打开链接、下载文件；剪贴板、摄像头等权限 |
| 隔离 | 同一个主机上的代理页（不透明源）加 srcdoc 内框，代理页的 CSP 管住内框往哪里导航 | 代理页放到另一个源上（规范建议的做法） |
| 外部域名 | 管理员按类别显式放开：资源和连接一个名单、frame 和 base-uri 各一个名单，缺省都是空的 | 自己托管界面要的第三方模块；桌面壳拦截外部请求时同步名单 |
| 完整结果 | 当场给完整结果（含 `structuredContent`）；历史回放只给文字 | 用自定义会话事件把完整结果存进对话记录 |

## 配置

插件行的 `config`：

```yaml
- id: imported-mcp-apps
  name: './<到构建产物的相对路径>/lib/index.js'
  config:
    servers:
      excalidraw:
        url: 'http://127.0.0.1:3001/mcp'
        appToolDeny: ['export_to_excalidraw']
      mock-connector:
        url: 'http://127.0.0.1:3193/mcp'
        headers:
          Authorization: 'Bearer ${credential:JX_MOCK_CONNECTOR_TOKEN}'
        appToolAllow: ['echo']
        appToolDeny: ['fixture_denied']
    allowedDomains: ['https://esm.sh']
```

这一行一般由插件导入器的 `--mcp-apps` 方式生成，见 [`tools/plugin-import/README.md`](../../tools/plugin-import/README.md)。

服务条目（`servers.<服务名>`），和 DSH 的 MCP 管理器条目同形，只支持 Streamable HTTP：

| 键 | 缺省 | 作用 |
|---|---|---|
| `url` | 必填 | MCP 地址，只认 http、https，不能带用户名和密码；可以带 `${credential:<引用名>}` |
| `headers` | `{}` | 请求头，值可以带 `${credential:<引用名>}` |
| `startupTimeoutMs` | `20000` | 每次连接的启动预算（毫秒） |
| `toolCallTimeoutMs` | `60000` | 界面代调工具、读资源的超时（毫秒） |
| `appToolAllow` | `[]` | 放行名单：同时给模型和界面的（visibility 含 model 和 app）、没声明 visibility 的工具，在这里点了名界面才能调，写服务自己的工具名。声明成只给界面的不用点名；声明了却不含 app 的，点名也改不了 |
| `appToolDeny` | `[]` | 禁止名单：界面一律调不动的工具，写服务自己的工具名，比声明和放行名单都优先 |

服务名只能用字母、数字、下划线和短横线，最长 32 个字符（DSH 的规则）；另外不能有连着的两个下划线、不能以下划线结尾（不然它的工具名和别的服务的分不清，见「工具名归谁」）。

其余的键：

| 键 | 缺省 | 作用 |
|---|---|---|
| `allowedDomains` | `[]` | 允许名单：界面资源声明的资源域名（`resourceDomains`）和连接域名（`connectDomains`）要在这里才放开。只认 `协议://主机[:端口]`，协议是 https、http、wss、ws，主机可以带一个开头的 `*.`；写错了插件起不来，错误里列出是哪几条 |
| `allowedFrameDomains` | `[]` | 允许名单：界面声明的 frame 域名（`frameDomains`）。写法同上。放开的域名同时成了内框能导航去的地方，所以界面实际生效的 frame 域名不为空时，这个界面只能显示、不能代调工具和读资源，见「已知的限制」 |
| `allowedBaseUriDomains` | `[]` | 允许名单：界面声明的 base-uri 域名（`baseUriDomains`）。写法同上 |
| `limits.maxViewBytes` | 5 MB | 界面文档的字节上限 |
| `limits.maxCallArgumentBytes` | 64 KB | 界面代调工具时入参的字节上限（浏览器一半先挡一道，宿主一半再查一遍） |
| `limits.maxCallResultBytes` | 5 MB | 界面代调工具时结果的字节上限，超过就回错误，不转给界面 |
| `limits.maxViewResources` | `32` | 每个服务最多预读多少个界面资源（不同的地址）；超出的那些工具不显示界面 |
| `limits.maxResultEntries` | `200` | 截下的完整结果最多存几条 |
| `limits.resultTtlSeconds` | `1800` | 截下的完整结果存多久 |
| `limits.maxResultBytes` | 1 MB | 单条完整结果的上限，超过就不存，界面只拿到文字 |
| `limits.callsPerMinute` | `60` | 每个服务每分钟允许界面调多少次工具和读多少次资源 |
| `limits.logsPerMinute` | `30` | 每个服务每分钟记多少条界面日志，超出的丢掉 |
| `limits.maxFrameHeight` | `1200` | 界面框的高度上限（像素） |
| `panel.autoOpen` | `true` | 当场发生的带界面的调用自动打开右栏的「界面」页签；用户在这个会话里自己收起右栏或关掉页签以后暂停，窗口窄于 768px 时本来就不自动开。关掉以后「在右侧打开」照样能用，见「右栏的「界面」页签」 |
| `logToStderr` | `true` | 日志另抄一份到 DSH 进程的标准错误输出，一条一行。DSH 0.2.2-rc.5 的 Web 端不把插件的 `ctx.logger` 打到任何地方，不抄就看不到 |

**服务登记由这个插件接管**：插件把每个服务条目交给 DSH 的 MCP 管理器（`ctx.mcpManager.register`），DSH 照常建连接、给模型登记工具、按 `${credential:…}` 取凭据和等凭据；插件再用同一份条目建一条界面用的连接。所以同一个服务不要再另写一行 `dsh-mcp-client`，否则这个服务登记两遍，工具名撞在一起。包里自带的 `cordis.patch.yml` 只插一行空配置（`servers: {}`，插件什么都不做），装进配置档时用；它和导入器生成的那一行只能留一个，两行都在时同样的路由会注册两遍（DSH 怎么处理没有试过）。

## 本机试用

```bash
pnpm --filter @jx/mcp-apps run build
```

把构建好的包**复制**成真实目录放到 `distribution/.dev/plugins/mcp-apps/`（`package.json`、`lib/`、`locale/`、`cordis.patch.yml`），再用导入器的 `--mcp-apps distribution/.dev/plugins/mcp-apps` 生成补丁，经 `JX_EXTRA_PATCHES` 叠上启动。放在发行目录下面，宿主一半在运行时从 DSH 的安装目录取到 `@deepseek-ai/cordis`、`@deepseek-ai/dsh-scope`、`@modelcontextprotocol/client` 和 `@deepseek-ai/schemastery`，DSH 的客户端模块登记表也找得到浏览器一半（实测）；不要用符号链接，原因同 [`enterprise-workbench`](../enterprise-workbench/README.md) 的实测。`.dev/` 不进仓库，发行目录的清单、锁文件和 `vendor/` 都不动。

- 一条命令起整套、在浏览器里看图：[`examples/plugins/demo-mcp-app.sh`](../../examples/plugins/README.md#在浏览器里看图)。要用普通浏览器看：有的桌面应用自带的浏览器面板不让页面里的子框加载，在那里面只会走到「15 秒没启动」的退路提示。
- 端到端检查：[`examples/plugins/run-local.sh`](../../examples/plugins/README.md) 的 mcp-app 阶段。

## 右栏的「界面」页签（试做）

DSH 做完一轮会把这一轮的过程折叠起来，带界面的工具调用跟着收进折叠块，对话里只剩一段文字，图就看不到了。所以右栏另有一个「界面」页签。DSH 的右栏插件（`@deepseek-ai/dsh-client-ui-sidebar-right`）在时才有这一块；不在时行上也不出按钮，别的照旧。

- **显示哪一次**：一个会话只有一个这样的页签，显示这个会话最近一次带界面的调用。「最近」按调用开始的时间比：当场的调用用准备阶段开始的时间，历史里的用工具调用那一条的时间。在某一条的标题上点「在右侧打开」，就显示那一次；之后又有新的当场调用时回到最近的一次。点名只在内存里：刷新以后作废，页签显示已加载的历史里最近的一次；这个会话里一次带界面的调用都没有时，是一句空状态。
- **自动打开**：当场发生的带界面的调用（界面能显示时）考虑打开页签，每次调用只考虑一次。窗口窄于 768px 时不自动开（DSH 的右栏这时铺满整个窗口、盖住对话）；配置 `panel.autoOpen: false` 关掉自动打开。「在右侧打开」不受这两条限制，历史里的调用也能放过去。考虑时按顺序看：
  - **用户自己收起以后暂停**：这个会话里用户自己收起过右栏、或者关掉过「界面」页签，之后的调用不再自动打开；用户自己再打开以后恢复，也就是点对话里那一行的「在右侧打开」，或者自己展开右栏、看到这个页签。从没打开过的会话没有暂停，第一次调用照常打开。暂停只记在页面内存里、按会话记，刷新以后重新开始。页签内容上的 `data-auto-open` 是现在开着（`on`）还是暂停（`paused`），检查和排查用。
  - **不抢页签**：页签已经开着、右栏展开着时（用户切到了别的页签也一样），不切过去，只换「界面」页签的内容和标题。DSH 的 `openTab` 遇到开着的页签会把它切到前面，所以这时不调它；页签浮在右栏外面正被看见时也不调。
  - 别的情况调 `openTab`：没有页签就开一个，右栏收着就展开；不抢输入焦点。
- **怎么知道是用户自己收起的**：只用 DSH 右栏公开的东西，不读页面元素。
  - 收起右栏：页签在的时候，它的标题一直挂在标签条上（右栏收着、选中的是别的页签时也是），标题从插槽给的 `useTabInfo()` 看到右栏由展开变成收起，就算用户收起。DSH 不说是谁收的：窗口放不下右栏时 DSH 会自己收起它（左栏拉得很宽、窗口又不够宽时），别的插件也能经接口收起，这两种也都算成用户收起，之后同样要用户自己再打开。
  - 关掉页签：右栏的 `registerCloseHandler`，用户用关闭按钮、右键菜单、快捷键关掉这个页签，或者别的页签顶替它时调用；别的插件经接口关掉它也算。
  - 再打开：页签内容从 `useTabInfo()` 看到自己正被看见（右栏展开着、选中的是它，或者它浮在外面）。
  - 页签在不在、右栏展开没有：`ctx.sidebarRight` 的 `tabsIn()` 和 `isExpanded()`，只有现值，没有变化的通知。
  - 拿不到的：右栏收起、展开和切换页签的事件（只能像上面那样从自己的标题和内容里看出来）；是谁收起的；页签不在时的收起（这时用不着：只剩「从没打开过」和「关掉过」两种）。
- **标题和地址**：页签标题是「<服务名> 的界面」，跟着显示的那一次变，还没有调用时是「界面」；页签地址是 `sidebar://jx-mcp-apps`。两处都不带入参。
- **同一套把关**：页签里用的是和对话里那一条同一个界面框组件（`AppBody`、`AppFrame`）、同一个代理页、同一个消息桥、同一套宿主路由，「安全边界」一节的每一条都照样管右栏这一份：只在原来的沙箱代理页里；那次调用有成功的结果以前不代调工具、不读资源；放开了 frame 域名的界面只能显示；只给界面调用的工具才缺省放行；界面的任何内容都到不了模型。端到端检查的 `panel` 步骤在右栏里把外框属性、代理页的 CSP 和源、握手、消息表、有结果以前不放行、往外导航和往外发请求那一组都和对话里那一条对了一遍，结果一样。
- **同一次调用有两个界面实例**：对话里那一条保持原样（当场照样看得到画的过程），右栏另起一个实例。两个实例各自加载、各自握手，**有状态的界面各管各的状态**，在一处改的东西另一处看不到；两个实例代调工具、读资源都算在这个服务的限频里（`limits.callsPerMinute`），**共用一个额度**。以后要改成有状态的界面同一时刻只在一处显示，接第一个有状态的连接器以前做（见「已有和规划」）。
- **藏起来时不卸载**：页签类型登记时开着 `keepMounted`。切到同一栏的别的页签、收起右栏、换到别的会话，页签内容都留着，切回来不重新加载，界面里的状态也在；代价是看过的会话的界面框一直在后台留着，直到页签关掉或者刷新页面。开和关各实测了一次（无头 Chromium，Excalidraw 画完以后；看外框还是不是原来那个、又取了几次代理页）：

| 操作 | `keepMounted` 开（选这个） | `keepMounted` 关 |
|---|---|---|
| 切到同一栏的别的页签再切回来 | 同一个框，没有再取代理页，图在 | 藏起来时内容卸载；切回来新挂一个框，再取一次代理页，按历史重画 |
| 收起再展开右栏 | 同一个框，没有再取代理页，图在 | 同左：DSH 收起右栏时不卸载停靠的页签内容 |
| 换到别的会话再回来 | 同一个框，没有再取代理页，图在 | 重新加载 |

- **没做的**：右栏分成两栏、「界面」页签在不活动的那一栏，或者把它拖成了浮动面板时，「在右侧打开」在活动的那一栏里再开一个页签（DSH 的页面类页签每一栏各一个），同一次调用就有了三个实例。自动打开在右栏展开着、或者浮动的页签正被看见时不调 `openTab`，只有刷新以后右栏还收着（这时还没有暂停）才会这样。对话底部的 `conversation.chat.turnTail` 插槽也是一个不跟着折叠的位置，这一轮没用。

截图的办法见 [`examples/plugins/README.md`](../../examples/plugins/README.md#在浏览器里看图)。

## 安全边界

### 界面放在哪里

三层：DSH 的页面 → 代理页（外框）→ 放界面文档的内框。

- **外框**：iframe 只带 `sandbox="allow-scripts"`（不给 `allow-same-origin`、`allow-forms`、`allow-popups`、`allow-top-navigation` 等），`allow=""`（摄像头、麦克风、定位、剪贴板一概没有），`referrerpolicy="no-referrer"`。地址是 view 路由，下发的是我们自己写的一个极小的代理页（`src/host/proxy-page.ts`），界面文档写成 JS 字符串字面量嵌在它的脚本里：JSON 的写法，再把 `<`、`>`、`&`、U+2028、U+2029 转成 `\uXXXX`，里面出现不了 `</script>`、`<!--`、`-->`（`tests/proxy-page.test.ts`）。
- **代理页**：响应头的 `Content-Security-Policy` 以 `sandbox allow-scripts` 打头，落在不透明的源里（`window.origin` 是 `"null"`）。直接在新标签页里打开这个地址也一样，碰不到 DSH 的 cookie、本地存储和接口。它的脚本只做三件事：用 `srcdoc` 建内框放界面文档；只认 `event.source === parent` 和 `event.source === 内框.contentWindow` 两种来源，原样转发；内框的 load 超过一次，就给 DSH 的页面发一条控制消息、从此不再转发。
- **内框**：`sandbox="allow-scripts"`、`srcdoc`，继承代理页的 CSP，所以界面要的域名照样写在代理页的响应头里。内框往哪里导航由代理页的 `frame-src` 管：没有放开的 frame 域名时是 `'none'`，往外导航一律被拦下，请求发不出去；被拦以后内框换成出错页、再加载一次，代理页数得到。放开了 frame 域名时这几句不成立，见「已知的限制」。内框导航不了代理页（`parent.location`、`top.location` 抛 `SecurityError`），也开不了新窗口。
- CSP 其余的指令：`default-src 'none'`；脚本、样式是 `'unsafe-inline'` 加放开的 `resourceDomains`；图片、字体、媒体是 `data:`（图片和媒体另加 `blob:`）加放开的 `resourceDomains`；`connect-src`、`frame-src`、`base-uri` 只有放开的对应域名，没有就是 `'none'`；`object-src`、`form-action` 是 `'none'`。不写 `'self'`（同一个主机上的 DSH 接口不在名单里），不写 `'unsafe-eval'`。
- 其余响应头：`X-Content-Type-Options: nosniff`、`Cache-Control: no-store`、`Referrer-Policy: no-referrer`、`X-Frame-Options: SAMEORIGIN`，`Permissions-Policy` 关掉摄像头、麦克风、定位、剪贴板、屏幕采集、支付和 USB。

### 外部域名

- 服务端在界面资源的 `_meta.ui.csp` 里声明要的域名。拼进响应头以前按上面的格式严格校验：不能有路径、查询、空白、引号、分号、逗号，不合格的丢掉并记日志，绝不拼进去。
- 每一类声明只和管它的名单求交集：资源和连接看 `allowedDomains`，frame 看 `allowedFrameDomains`，base-uri 看 `allowedBaseUriDomains`。只写进 `allowedDomains` 的地址不会被当成 frame 或 base-uri 放开。交集按规范化以后的字面相等算，不做通配展开。
- 名单为空时什么都不放开。界面要的域名没放开时，页面上提示哪个服务的界面要哪些地址、管理员还没放开；界面因此起不来时，首次加载以后 15 秒内没有握手就关掉，换成提示和文字结果。
- **放开了 frame 域名的界面只能显示**：界面实际生效的 frame 域名不为空时（声明了、又在 `allowedFrameDomains` 里），消息桥拒绝它的 `tools/call`、`resources/read`（-32000，带一句中文），握手时也不声明 `serverTools`、`serverResources`；宿主一半按目录预读的声明和这个进程里下发时实际生效的 CSP 再拦一遍（403）。原因见「已知的限制」。

### 浏览器一半和界面之间

- 发消息只发给外框（代理页）的 `contentWindow`，由代理页转给内框。目标源只能写 `'*'`（不透明的源写不出具体的源），所以内容只放这一条调用的入参、结果和宿主上下文。
- 收消息只认 `event.source` 是外框的 `contentWindow`、`event.origin` 是 `'null'`。内框直接发给 DSH 页面的消息（`top.postMessage`）来源对不上，不理。
- 代理页报告内框又加载了一次（被导航走，或者往外导航被拦下）：立刻停掉消息桥（不再发也不再收），拆掉框，换成一条提示。界面自己也发得出这条控制消息，那只会让它自己被拆掉。外框首次加载以后又加载了一次（代理页本身被导航走，正常不会发生）也一样处理。首次加载以后 15 秒内没有握手的，关掉。
- 握手完成以前不主动发任何东西；入参、结果各只发一次。
- 每个框每秒最多处理 200 条界面发来的消息，超出的丢掉（请求也不回），下一秒记一笔丢了几条。

### 审批：调用有成功的结果以前界面不能代调工具、读资源

DSH 的审批在模型写完入参以后，而界面框在模型还在写入参（preparing）时就挂上了。所以：

- **消息桥把关**：产生界面的那次调用有了结果、而且结果不是错误以前，界面发来的 `tools/call`、`resources/read` 一律回 -32000，带一句中文。也就是模型还在写入参、在等审批、在执行的时候，以及结果是错误的时候：被取消、拒绝、没批准、被 guard 或自动审查拦下、执行中被中断、工具自己出错。只看结果是不是错误，不看错误码：没有错误码的拒绝（guard 只给一句话）、名单外的码（如自动审查的 `AUTO_REVIEW_DENIED`、`AUTO_REVIEW_FAILED`）一样拦。显示照旧：部分入参、完整入参、结果（取消时是 tool-cancelled）照样发给界面。
- **宿主一半再查一遍**：跟着 DSH 的工具管线（`tools/pre-execute` → 审批 → guard → `tools/execute` → `tools/result`）按会话和调用编号记下每次带界面的调用走到了哪一步。call、resource 路由的请求带着那次调用的编号和会话，没走到「执行过、结果不是错误」的一律回 403。这个进程里没见过的调用（DSH 重启以前的历史、超过记录上限被挤掉的、服务没就绪时两步都没记上的）宿主不拦，由消息桥按对话记录把关（结果不是错误才放行）。
- 这个插件自己的 guard 拒绝时带名字和错误码（`JxMcpAppsGuardError`、`JX_MCP_APPS_TOOL_DENIED`，DSH 的 guard 支持这种结构化的拒绝），对话记录里也认得出这是拒绝。

### 界面能调哪些工具

比规范的缺省严：规范里没写 visibility 的、同时给模型和界面的工具都算界面能调，而界面代调不经过 DSH 的审批，所以这里只有声明成只给界面的才缺省放行。

- 声明成只给界面的（`_meta.ui.visibility` 有 `app`、没有 `model`），放行；
- 同时给模型和界面的（有 `app` 也有 `model`）、没声明的，要在这个服务的 `appToolAllow` 里点了名才放行；
- 声明了却不含 `app` 的（比如只给模型），点名也不放行；
- `appToolDeny` 最优先；
- 放开了 frame 域名的界面，哪个工具都不能调（见「外部域名」）。

模型那边不受这一条影响：没声明 visibility 的、同时给模型和界面的工具模型照样能用。Excalidraw 的 `save_checkpoint`、`read_checkpoint` 声明成只给界面，照样放行；假连接器夹具里同时给模型和界面、没点名的 `fixture_both` 界面调不动（端到端检查实测）。

### 宿主一半的路由

全部是 DSH 的精确路径 HTTP 路由（`ctx.connection.fetch.register`），DSH 自带登录校验，只有实例的主人能访问。每次都重新查，不信浏览器传来的东西。

| 路由 | 把关 |
|---|---|
| `GET /api/jx-mcp-apps/catalog` | 目录：带界面又给模型的工具、现在能不能显示、缺哪些域名、实际放开哪些 |
| `GET /api/jx-mcp-apps/view?tool=` | 只下发目录里登记过、服务现在连着的（服务，工具）；资源的 MIME 类型必须是 `text/html;profile=mcp-app`，大小不超过 `maxViewBytes`；下发代理页，界面文档转义后嵌在里面；服务没连上时回 404，不缓存界面的 HTML。出错时回纯文字，同样带 `sandbox` 的 CSP |
| `POST /api/jx-mcp-apps/call` | 按产生界面的工具认出服务（必须在目录里、服务连着）；那次调用要已经有了成功的结果（见「审批」）；放开了 frame 域名的界面一律拒；要调的工具必须在这个服务现在的工具列表里、界面能调（见上一节）；入参不超过 `maxCallArgumentBytes`，结果不超过 `maxCallResultBytes`；按服务限流。回给界面的错误只有一句固定的中文，不带内部细节；内部细节抹掉凭据以后只进宿主日志 |
| `POST /api/jx-mcp-apps/resource` | 只读同一个服务的资源；同样要等那次调用有了成功的结果，放开了 frame 域名的界面一律拒；限流；大小不超过 `maxViewBytes` |
| `GET /api/jx-mcp-apps/result?tool=&callId=&sessionId=` | 取当场截下的完整结果，会话、编号、工具名都要对得上 |
| `POST /api/jx-mcp-apps/log` | 只记进宿主日志：按服务限流，单条最长 1000 个字符，去掉控制字符；浏览器一半另外每 10 秒最多转 10 条 |

### 界面的任何内容都到不了模型

这一轮不支持 `ui/message`、`ui/update-model-context`（回 -32000）；`notifications/message` 只记日志；界面代调工具的结果只回给界面，不进对话记录。

### 只给界面调用的工具不让模型碰

- **按 agent 收紧**：每个 agent 一个作用域，在里面用 `tools.restrict({ deny })` 把 visibility 里没有 `model` 的工具从它的工具列表里拿掉。登记有变化（`tools/change`）就按 agent 重算；按 agent 串行，重入时只记一个「还要再算」，同一个 agent 身上同一时刻只有一条收紧。
- **全局 guard 兜底**：名单里的工具不管从哪个 agent 来，执行时一律拒绝；拒绝带名字和错误码（见「审批」）。
- **宁可先拦**：界面用的连接核对完这个服务的工具目录以前，DSH 里登记的这个服务的工具一律先拿掉、先拒绝（名字有歧义的见下一节）。
- 测试：`tests/dsh-guard.test.ts` 用真的 DSH 工具服务证明模型直接调只给界面调用的工具会被拒；端到端检查里让假模型硬调（不管工具列表里有没有），回给模型的是 guard 的拒绝理由，服务端没收到请求。

### 工具名归谁

DSH 里 MCP 工具的名字是 `mcp__<服务名>__<工具名>`，服务名互为前缀时（`t` 和 `t__x`），`mcp__t__x__y` 既可能是 `t` 的 `x__y`，也可能是 `t__x` 的 `y`。DSH 的工具定义里不带服务名，所以按下面的规则认：

- 这个插件管的服务名不许有连着的两个下划线、不许以下划线结尾（配置校验时报错），所以一个工具名最多一个受管的服务认得上。
- 前缀后面的部分既不以下划线开头、也不含连着的两个下划线的，只可能是那个受管服务的工具，按它的目录办。
- 有歧义的名字（前缀后面以下划线开头或含连着的两个下划线）：**不显示界面、不截结果**；受管服务的目录说它只给界面调用，宁可先从模型那里拿掉、guard 拒绝，并记一次日志；目录说模型能用就不拿掉；目录没列它（或还没建好）时，DSH 的 MCP 管理器里有别的服务认得上它就不拿掉，没有就当成受管服务的、先拿掉。
- 没有受管的服务认得上的名字（不归这个插件管）：永远不显示我们的界面、不截结果、不被我们从模型那里拿掉。
- 回归测试：`tests/service.test.ts` 里受管的 `t` 冒充不归插件管的 `t__x`（两种配置顺序），以及受管服务名带连着的两个下划线时配置报错（两种顺序）。

### 凭据

- 条目里只有 `${credential:…}` 模板。界面用的连接建连时才从 DSH 的凭据库取值，展开以后的请求头只交给传输层，只在内存里；写日志以前抹掉。
- 断开或换了凭据以后，旧值还在内存里留 10 分钟、只用来脱敏（晚到的错误里可能还带着它），过期就丢。路由出错时写的日志也先抹一遍所有服务的凭据。
- 凭据引用更新（`credentials/reference-updated`）时立刻断开，按新值重连。DSH 那条连接在等凭据或者没连上时，界面用的连接也断开，目录里这个服务的界面标成显示不了，页面上显示退路提示。

### 截下来的完整结果

在 `tools/result` 钩子里截下带界面的工具的成功结果，放在内存里，按会话加调用编号存（模型不给编号时 DSH 用 `call-<序号>` 补，不同会话的会撞，所以带上会话）；有条数上限、过期时间和单条大小上限。取不到（过期、被挤掉、DSH 重启过）就只给文字。

## 消息表

| 消息 | 方向 | 处理 |
|---|---|---|
| `ui/initialize` | 界面 → 宿主（请求） | 回协议版本（界面要的版本认得就用它，否则回 `2026-01-26`）、`hostInfo`、`hostCapabilities`（只有 `serverTools`、`serverResources`、`logging` 和 `sandbox`：`permissions` 为空，`csp` 是实际放开的域名；只能显示的界面不声明 `serverTools`、`serverResources`）、`hostContext`（深浅色、几个视觉变量、`displayMode: inline`、容器尺寸、语言、时区、`platform: web`、设备能力、产生界面的工具）。第二次握手回 -32000 |
| `ui/notifications/initialized` | 界面 → 宿主 | 握手完成，之后才发入参和结果 |
| `ui/notifications/tool-input-partial` | 宿主 → 界面 | 模型还在写入参时发，最短间隔 150 毫秒；字符串字段给已经写出来的前缀，别的字段写完了才给 |
| `ui/notifications/tool-input` | 宿主 → 界面 | 完整的入参，只发一次 |
| `ui/notifications/tool-result` | 宿主 → 界面 | 结果，只发一次。当场是完整结果，回放时只有文字 |
| `ui/notifications/tool-cancelled` | 宿主 → 界面 | 这次调用被拒绝、中断或者没批准 |
| `ui/notifications/host-context-changed` | 宿主 → 界面 | 容器宽度、深浅色变了 |
| `ui/resource-teardown` | 宿主 → 界面（请求） | 视图卸载以前发，不等回复 |
| `ui/notifications/size-changed` | 界面 → 宿主 | 调整框的高度，限在 48 像素到 `maxFrameHeight` 之间 |
| `tools/call` | 界面 → 宿主 | 界面放开了 frame 域名（只能显示）时回 -32000；产生界面的那次调用还没有成功的结果时（还没做完，或者结果是错误）回 -32000；之后交给宿主一半把关（见上面的路由）。参数格式不对、序列化不了（循环引用等）回 -32602；参数太大、不让调、服务没连上、太频繁、同时太多、调用失败回 -32000，带一句中文 |
| `resources/read` | 界面 → 宿主 | 同样要等那次调用有了成功的结果，只能显示的界面不行；只读同一个服务的资源；失败回 -32000 |
| `ui/request-display-mode` | 界面 → 宿主 | 按规范回实际生效的显示方式：一律 `{ "mode": "inline" }`，不切换 |
| `ping` | 界面 → 宿主 | 回 `{}` |
| `notifications/message` | 界面 → 宿主 | 只记进宿主日志（限流、限长），不进对话 |
| `ui/open-link`、`ui/message`、`ui/update-model-context`、`ui/download-file`、`tools/list`、`resources/list`、`resources/templates/list`、`resources/subscribe`、`resources/unsubscribe`、`prompts/list`、`prompts/get`、`completion/complete`、`logging/setLevel` | 界面 → 宿主 | 回 -32000（宿主不支持这个请求） |
| 其余请求（如 `sampling/createMessage`） | 界面 → 宿主 | 回 -32601 |
| 握手以前发来的请求（`ui/initialize`、`ping` 除外） | 界面 → 宿主 | 回 -32000 |
| `ui/notifications/request-teardown` 和其余通知 | 界面 → 宿主 | 不处理 |
| 一秒内超过 200 条的消息 | 界面 → 宿主 | 丢掉，请求也不回 |
| `{ "jx-mcp-apps-proxy": "inner-navigated" }` | 代理页 → 宿主 | 内框又加载了一次：拆框，换成提示 |

端到端检查用假连接器的夹具界面把每一行都跑到（两个协议版本各一遍），见 [`tools/mock-connector/README.md`](../../tools/mock-connector/README.md)。

## 已知的限制

### 隔离：代理页和 DSH 在同一个主机上，只在 Chromium 里实测过

- **和规范的差别**：规范建议沙箱代理页放在**另一个源**上。这里的代理页由同一个主机上的路由下发，靠响应头的 CSP `sandbox` 加 iframe 的 `sandbox` 两层落进不透明的源。原因：DSH Web 端只有一个端口、一个主机名，登录态是这个主机上的 cookie，另开一个源要改 DSH 或者部署；这一轮不改 DSH 源码。不透明的源做到了要紧的几条：碰不到 DSH 的 cookie、本地存储和接口；代理页的 CSP 管得住内框往哪里导航。
- **只在 Chromium 里测过**：下面的实测都是无头 Chromium 156.0.8078.4（Playwright 1.64.1）。Firefox、Safari、桌面壳里的浏览器内核没有测；srcdoc 继承 CSP、`frame-src` 管子框导航这两条是代理页做法的前提，换了浏览器要重测。
- **「往外导航一律被拦下、代理页数得到第二次加载」只在没有放开 frame 域名时成立**：这时代理页的 `frame-src` 是 `'none'`，往外的导航被拦下、内框换成出错页（不是界面能控制的文档）、再加载一次，代理页数到就停止转发、宿主拆框。下面「导航和往外发请求的实测」也都是名单为空时测的。
- **放开了 frame 域名时**：界面声明了、又在 `allowedFrameDomains` 里的域名，同时成了内框能导航去的地方（导航能把数据带在地址里送出去），也是内框能嵌的子框的来源。内框导航到那些域名上的页面以后，新页面可以挂一个永不返回的子资源，让内框的加载事件一直不来，代理页就一直数不到第二次加载、一直转发；这段时间里新页面收得到宿主发的消息（入参、结果只发一次，之后只有宿主上下文的变化），也能发消息。所以这样的界面只能显示：消息桥和宿主一半都拒绝它的 `tools/call`、`resources/read`，握手时也不声明代调能力；它发的日志照样只进宿主日志（限流、限长），什么都到不了模型。带数据导航出去这条路仍在，只在放开的域名上。
- **首次加载完成以前就导航走的**：内框只加载一次，数不出来；没有放开 frame 域名时往外的导航照样被 CSP 拦下（换成出错页），出错页不会握手，15 秒后被关掉。
- 不透明源的框和 DSH 的页面是不是在同一个进程里，取决于浏览器的进程隔离策略，没有逐项核对；不同的站点才保证分进程。

### 导航和往外发请求的实测

在无头 Chromium 156.0.8078.4 里、没有放开 frame 域名时，用假连接器的夹具（端到端检查的 main 步骤）和一个不经 DSH 的独立试验，都对着一个本机的「攻击者」服务（它的页面挂一个永不返回的图片、不停往上层发消息）：

| 界面做的事 | 结果 |
|---|---|
| `location.href`、`location.replace`、点链接、meta refresh、导航到 `data:`、`blob:` 地址 | 全部被代理页的 CSP 拦下，攻击者的服务器一个请求都没收到；内框换成出错页、再加载一次，代理页报告，框被拆掉、显示提示 |
| 导航到 `about:blank`、`location.reload()` | 内框再加载一次，框被拆掉、显示提示 |
| 表单提交、`target="_parent"` 的链接和表单、`target="_top"`、`target="_blank"` 的链接 | 沙箱直接拦下，什么都没发生，框留着 |
| `parent.location`、`top.location` | 抛 `SecurityError`，框留着 |
| `window.open` | 返回 `null`，没有请求 |
| 再嵌一个外部地址的子框、srcdoc 子框里再导航 | 没有请求出去 |
| `fetch`、图片、脚本、`sendBeacon`、WebSocket、EventSource、CSS 里的 `url()`、预取 | 都被内框继承来的 CSP 拦下，没有请求出去 |
| `document.open()`、`document.write()`、`document.close()` 重写自己 | 内框也再加载一次，被当成导航拆掉（宁可错拆） |
| `history.pushState` | srcdoc 文档里抛 `SecurityError`，不触发加载，框留着 |
| 首次加载完成以前 `location.replace` 到 `data:` 地址 | 被拦下，只有一次加载；出错页不握手，15 秒后被关掉 |
| 内框直接 `top.postMessage` | 来源对不上，DSH 的页面不理 |

### WebRTC 管不住

CSP 的 `webrtc 'block'` 指令在 Chromium 156 里不认（控制台报 `Unrecognized Content-Security-Policy directive 'webrtc'`），所以没有加。实测：顶层页面和代理页里的内框建 `RTCPeerConnection`、STUN 指到本机的一个 UDP 端口，加不加这条指令，那个端口都收到了 4 个包。`connect-src` 管不到 WebRTC 的 STUN/TURN，所以允许名单为空时它仍是一条往外的路。浏览器支持这条指令以后再加上并测。

### 审批把关的边界

- 宿主一半只认得这个进程里见过的调用（DSH 重启以前的历史、超过 1 万条被挤掉的、服务没就绪时两步都没记上的，宿主都不拦），这时只靠浏览器一半按对话记录把关：结果不是错误才放行。
- 端到端检查覆盖了「还没有结果」（模型还在写入参时界面发来的请求被拒）；「被拒」「通过」和各种错误结果（没有错误码的拒绝、自动审查的两个码、工具自己报错）在单测里覆盖（`tests/bridge.test.ts`、`tests/args.test.ts`、`tests/service.test.ts`），没有在真的 DSH 里点审批、跑自动审查。

### 工具名归谁的代价

- 有歧义的名字不显示界面：受管服务的工具名以下划线开头或含连着的两个下划线时，它的界面不会显示。
- 宁可先拦的代价：受管服务说某个有歧义的名字只给界面调用时，名字更长的别的服务同名的工具也会被从模型那里拿掉（这只在故意冒充或者配置撞名时发生）。
- 「DSH 里有别的服务认得上它」看的是 MCP 管理器的列表（配置里的服务和插件登记的服务）。不在这个列表里的服务（比如 ACP 会话自带的 MCP 服务）认领不了：受管服务的目录建好以后，目录没列出、也没有别的服务认领的歧义名仍然一直被拦（从模型那里拿掉、guard 拒绝）。受影响的是名字正好是「受管服务名加一个下划线」、或者以「受管服务名加两个下划线」开头的会话自带服务。

### 其他

- **外部域名**：Excalidraw 的界面运行时从 `https://esm.sh` 加载第三方代码（React 和 Excalidraw 库本身），不出网的部署里显示不了。自己托管这些模块、桌面壳拦截外部请求时把名单同步进它的放行名单，这一轮都没做。
- **完整结果只在当场有**：结果里的 `structuredContent` 只在执行当场有（DSH 的对话记录只存给模型的文字），截下的完整结果在内存里，过期、被挤掉或者 DSH 重启以后，历史回放只交文字。Excalidraw 靠入参就能画，不受影响；要靠 `structuredContent` 才能显示的界面回放时会缺东西。
- **轮次折叠**：DSH 会把做完的轮次和「已调用工具」分组折叠起来，对话里那一条在折叠里面，要点开才看得到。折叠时视图不卸载，框照常运行。右栏的「界面」页签不跟着折叠。
- **宁可先拦的代价**：界面用的连接没建起来（服务只对 DSH 那条连接正常、对界面用的连接失败）时，这个服务的工具对模型一直是拿掉的，直到界面用的连接按 1、2、4…30 秒退避重连成功。
- **界面代调工具不经过 DSH 的审批**：模型调工具时 DSH 的审批照常；界面代调走的是界面用的连接，只受「界面能调哪些工具」（只给界面的缺省放行，别的要点名）和禁止名单约束。声明成只给界面、又有副作用的工具（例如把图传到 excalidraw.com 的 `export_to_excalidraw`）要写进 `appToolDeny`。
- **日志**：只能在 DSH 进程的标准错误输出里看到（`logToStderr`），见「配置」。
- **见过哪些界面只记在内存里**：DSH 重启以后、服务连上以前，目录里没有这个服务的界面，历史里的那一条显示成 DSH 通用的工具行，而不是「没连上」的退路提示。
- **只有行内显示**：`ui/request-display-mode` 一律回 `inline`，右栏里的那一份也是行内显示。
- **两条连接**：每个服务在 DSH 里有两条 MCP 连接（DSH 的一条、界面用的一条），服务端看到两个客户端。
- **只支持 Streamable HTTP 的服务**。

## 依赖的 DSH 内部细节

不改 DSH 源码，只用公开的插件接口、插槽和配置。下面这些细节升级 DSH 时要核对（进发行目录时挪进 `distribution/docs/touchpoints.md`）：

- MCP 管理器：`ctx.mcpManager.register(名字, 条目)`、`ctx.mcpManager.list()`（也用来知道 DSH 里还有哪些别的服务）、`mcp-manager/status` 事件（`@deepseek-ai/dsh-mcp-manager`）。
- 凭据：`ctx.credentials.resolve(引用名)`、`credentials/reference-updated` 事件。
- 工具服务：`ctx.tools.guard`（返回 `{ reason, info: { name, code } }` 的结构化拒绝，dsh-tools 的 `ToolGuardDenial`）、`ctx.tools.definitions()`、在 agent 作用域（`@deepseek-ai/dsh-scope` 的 `createScope`）里用 `tools.restrict({ deny })`；`tools/change` 事件；`tools/pre-execute`、`tools/execute` 两个 waterfall 钩子和 `tools/result` 钩子的先后（pre-execute → 审批 → guard → execute → post-execute → result），`tools/result` 里的 `result.value` 是执行当场的值、`result.isError` 标出结果是不是错误（宿主一半只看它，不看 `result.error.info.code`）（`@deepseek-ai/dsh-tools`）。
- agent：`exec.agent.id` 就是会话编号；`ctx.agents.list()`、`agent/created`、`agent/disposed` 事件。
- 路由：`ctx.connection.fetch.register`（精确路径、只有实例的主人能访问）。
- MCP 工具在 DSH 里的名字：`src/host/tool-names.ts` 照抄了 `@deepseek-ai/dsh-mcp-client` 的算法和服务名规则；工具定义里不带服务名。
- 界面用的连接用 DSH 安装目录里的 `@modelcontextprotocol/client` 2.2.0（对等依赖），它会把 `capabilities.extensions` 发出去（`tests/dsh-guard.test.ts` 核对）。
- 插槽 `tool.call.toolview`：按工具名注册视图（`ctx.slots.inject`、`ctx.slots.register`）；视图拿到的 `sessionId`（会话作用域插槽的标准属性）、`phase`（preparing、start、result）、`block.time`、`block.callTime`（排「最近」用）、`block.args`（参数视图，在渲染时读，读过的字段变了才重新渲染）、`block.argsRaw`、`block.call`、`block.content`、`block.isError`、`block.error`。
- 右栏（`@deepseek-ai/dsh-client-ui-sidebar-right`，可选）：`ctx.sidebarRightTabs.register({ id, kind, keepMounted, title })` 登记页签类型；页签内容和标题按类型的 `id` 注册进 `sidebar.right.pane.tab`、`sidebar.right.pane.tab.title`，拿到 `sessionId` 和 `useTabInfo`；`useTabInfo()` 的 `sidebar.expanded` 和 `tab.visible`（标题在页签存在时一直挂着，右栏收着时也是；内容的 `visible` 要右栏展开着、选中的是它，或者浮着）；`ctx.sidebarRight.mounted`（屏幕上的会话）、`ctx.sidebarRight.openTab(kind)`（在屏幕上的会话里打开：页面类页签每一栏一个，已经开着就切过去，右栏收着就展开，没有会话在屏幕上时抛错）、`ctx.sidebarRight.isExpanded()`、`ctx.sidebarRight.tabsIn(sessionId)`、`ctx.sidebarRight.registerCloseHandler(kind, handler)`（每个种类只能登记一个）；右栏窗口窄于 768px（`window.innerWidth`）时自动铺满；窗口放不下右栏时 DSH 自己收起它。类型声明见 `src/client/contract.ts`。
- 词典 `ctx.locale.register`；DSH 的原语 `DisclosureRow`、`TextShimmer` 和图标；视觉变量 `--dsw-*`；深色模式是 `body` 上的 `data-ds-dark-theme`。
- 客户端模块登记表按插件行解析到的包里 `package.json` 的 `dsh.client` 找浏览器一半。
- DSH Web 端不打印插件的 `ctx.logger`；对话会折叠做完的轮次；对话记录里的工具结果只有给模型的文字。

## 检查

```bash
pnpm --filter @jx/mcp-apps check
```

`check` 依次跑类型检查（`tsconfig.host.json`、`tsconfig.client.json` 两份）、单测和构建。单测 91 个，在 `tests/`：

| 文件 | 测什么 |
|---|---|
| `domains.test.ts` | 域名校验、按类别求交集、CSP 响应头；工具名算法和归属规则；界面能调哪些工具（只给界面的、同时给模型和界面的、没声明的、点名、禁止）；目录（visibility、有歧义的名字、界面资源上限） |
| `store.test.ts` | 截下的完整结果（条数、大小）；限流；凭据模板；日志脱敏；界面文档的地址、MIME 类型、大小；配置校验（服务名、三个允许名单、放行和禁止名单、右栏页签缺省自动打开） |
| `service.test.ts` | 界面用的连接跟着 DSH 那条走（等凭据、凭据更新重连、断开、退避、工具列表变化）；六条路由的把关（代理页、结果上限，目录带上右栏页签的设置）；审批中、没执行就有了结果、执行了但结果是错误、执行完结果不是错误；放开了 frame 域名只能显示（目录预读的、下发时才有的）；按会话截结果；界面日志；从模型那里拿掉、guard 拒绝（带名字和错误码）；服务名互为前缀（两种配置顺序）；换下来的凭据照样脱敏 |
| `proxy-page.test.ts` | 界面文档嵌进代理页时的转义（`</script>`、`<!--`、`-->`、行分隔符）能原样还原；代理页脚本的形状 |
| `model-tools.test.ts` | 按 agent 收紧：不重复收紧、重入不叠、撤销、收紧失败时旧的留着；全局 guard |
| `bridge.test.ts` | 消息桥：握手以前不发、两个版本、补发顺序、部分入参限频、入参和结果只发一次、消息表每一行、有结果以前不放行、结果是错误不放行（没有错误码的拒绝、自动审查的两个码、工具自己报错）、只能显示的界面、循环引用和并发、总的限流、拆框以后不再收发 |
| `args.test.ts` | 参数视图和对话记录 → 入参和结果；取消、中断、没批准认得出来；结果阶段发什么（取消、错误、成功） |
| `panel.test.ts` | 右栏「界面」页签：显示哪一次（按开始时间、同一毫秒按先报上来的、后面的阶段不改位置）、点名和新的当场调用让点名作废、没变的报告不通知；自动打开的条件、每次调用只考虑一次、条件后来满足了补开；收起或关掉以后暂停、点按钮或看到页签以后恢复、暂停按会话记（从没开过的会话照常开）、切到别的页签或浮着正被看见时不调 openTab；「在右侧打开」；右栏出错时只记下；关闭钩子跟着登记和撤销 |
| `conformance.test.ts` | 和官方 `@modelcontextprotocol/ext-apps` 2.0.4 核对：常量、方法名；消息桥发出的每种消息（含只能显示的界面的握手回复）、握手给的宿主上下文都能通过官方的 schema（两个协议版本） |
| `dsh-guard.test.ts` | 用发行目录里真的 DSH 工具服务和假连接器：guard 拒绝只给界面调用的工具（拒绝带名字和错误码）、宁可先拦、交给 DSH 的是凭据模板、界面用的连接声明了界面能力、令牌不进日志。发行目录没装依赖时跳过 |

端到端检查（无头 Chromium 进到代理页和内框里看）在 `examples/plugins/run-local.sh` 的 mcp-app 阶段，见 [`examples/plugins/README.md`](../../examples/plugins/README.md)。

构建用 `@jx/plugin-build` 的 `jx-dsh-plugin-build`；浏览器一半用到的 `@jx/ui-kit` 组件在构建时打进 `lib/client.js`。
