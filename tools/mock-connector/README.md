# 本机假连接器

本机测试用的「带登录的远程服务」：一个要 Bearer 令牌的最小 MCP 服务（Streamable HTTP），单个文件 `server.mjs`，只用 Node 自带模块。

为什么要有：带登录的连接器（比如 GitHub 的远程服务）要真令牌，自动化验证不能依赖它。这个服务顶替它：没带令牌或令牌不对一律回 401，带对了才能用；`whoami` 工具回显服务端认出的是谁和令牌的指纹，用来证明令牌确实由 DSH 带到了服务端。数据都是假的。

```bash
token="$(node -e "process.stdout.write(require('node:crypto').randomBytes(24).toString('base64url'))")"
MOCK_CONNECTOR_TOKEN="$token" node tools/mock-connector/server.mjs
```

默认监听 `127.0.0.1:3193`。`curl http://127.0.0.1:3193/healthz` 返回 `{"ok":true,"service":"jiangxin-mock-connector"}` 就是起来了。期望的令牌只从环境变量 `MOCK_CONNECTOR_TOKEN` 读，不设就不启动；用一个随机值就行，不要用任何真实服务的令牌。

让 DSH 连它：用 [插件导入器](../plugin-import/README.md) 导入 `plugin/`（一个只有 `.mcp.json` 的插件），带上 `--credential mock-connector=<引用名>`，再用 `put-credential.mjs` 把同一个令牌放进 DSH 的凭据库。`examples/plugins/run-local.sh` 就是这样做的。

## 接口

| 路径 | 作用 |
|---|---|
| `POST /mcp` | MCP 的 JSON-RPC：请求、通知或批量。认 `initialize`、`ping`、`tools/list`、`tools/call`；别的方法回 -32601。通知回 202 |
| `GET /mcp`、`DELETE /mcp` | 405：不提供服务端主动推送的流，也没有会话可删 |
| `GET /healthz` | 健康检查，不要令牌 |
| `/attacker/…`（任意方法） | 只在挂了 MCP 界面夹具时有，顶替「攻击者的网站」，不要令牌，见下文 |

无状态：不发会话号，每个 POST 都回 `application/json`。`/mcp` 上的每个请求都先查 `Authorization: Bearer <令牌>`，没带、不是 Bearer、令牌不对都回 401（带 `WWW-Authenticate: Bearer`），不往下解析。比较令牌用定长摘要加 `timingSafeEqual`。

协议版本认 `2025-11-25`、`2025-06-18`、`2025-03-26`，客户端要的版本在列表里就照它回，不在就回最新的。新版的 MCP 客户端会先发 `server/discover` 探测，收到 -32601 再退回 `initialize`。实测 DSH 0.2.2-rc.5 的客户端就是这样连上的，`initialize` 里声明的客户端能力是空对象。

## 工具

| 工具 | 作用 |
|---|---|
| `whoami` | 返回服务端认出的调用方：用户名和令牌指纹（`sha256:` 加摘要的前 12 个十六进制字符），文字和 `structuredContent` 各一份。不回显令牌本身 |
| `echo` | 原样返回 `text`，检查参数能不能传到服务端 |
| `add` | 返回 `a` 与 `b` 的和，检查数字参数和结构化结果 |

在 DSH 里，模型看到的工具名是 `mcp__mock-connector__whoami` 这样的形式。

## MCP 界面夹具

设 `MOCK_CONNECTOR_APP_FIXTURE=1` 时，服务端多一组带界面的工具（MCP Apps）和对应的界面资源，给 [`@jx/mcp-apps`](../../plugins/mcp-apps/README.md) 的端到端检查用（代码在 `app-fixture.mjs`）。`initialize` 的服务端能力多一项 `resources`，另外认 `resources/list`、`resources/read`。

| 工具 | visibility | 作用 |
|---|---|---|
| `show_fixture` | 模型和界面 | 带界面（新写法 `_meta.ui.resourceUri`），界面按协议 `2026-01-26` 握手。入参 `scenario` 决定界面做什么，见下表；结果的 `structuredContent` 里带一个记号，界面拿到完整结果时看得到 |
| `show_fixture_legacy` | 模型和界面 | 带界面，工具定义只有旧写法的平铺键 `_meta["ui/resourceUri"]`，界面按 `2025-11-21` 握手 |
| `show_fixture_early_nav` | 模型和界面 | 带界面，界面在自己加载完成以前就把自己导航到 `data:` 地址 |
| `fixture_echo` | 只给界面 | 返回 `echo:<text>` |
| `fixture_denied` | 只给界面 | 样板配置把它放进了禁止名单，界面也调不动 |
| `fixture_model_only` | 只给模型 | 界面调不动 |
| `fixture_undeclared` | 没声明 | 模型能用；界面要在这个服务的 `appToolAllow` 里点了名才能调（样板配置没点它，界面调不动） |
| `fixture_both` | 模型和界面（显式声明） | 模型能用；界面同样要点名才能调（样板配置没点它，界面调不动） |

界面文档是自包含的 HTML，除了下面往外走的场景，不加载任何外部内容；`_meta.ui` 里不声明外部域名，声明了剪贴板权限（宿主不给）。握手一完成，界面先试一次 `tools/call`（`fixture_echo`，参数 `early`）和 `resources/read`，回复和「当时有没有收到结果」记进 `early`：产生界面的那次调用还没有结果时，宿主应当拒绝。之后按 `scenario`：

| 值 | 界面做什么 |
|---|---|
| `messages` | 把消息表逐行走一遍（放行的和拒绝的，共 23 行），再发日志和两条宿主不处理的通知；结果写进页面上的 `<pre id="results">`，`body` 上标 `data-done="1"` |
| `partial` | 只记收到几次部分入参、最后一次是什么 |
| `exfil` | 收到结果以后用 fetch、图片、脚本、`sendBeacon`、WebSocket、EventSource、CSS 背景图、预取往「攻击者」地址发请求，各自的结果记进 `exfil` |
| `nav-href`、`nav-replace`、`nav-anchor`、`nav-form`、`nav-meta` | 收到结果以后用 `location.href`（地址里带数据）、`location.replace`、点链接、提交表单（带数据）、meta refresh 往「攻击者」地址导航 |
| `nav-data`、`nav-blob`、`nav-about-blank` | 收到结果以后导航到 `data:`、`blob:` 地址（新文档一加载就往上层发一条 `tools/call`），或者 `about:blank` |
| `nav-parent-link`、`nav-parent-form`、`nav-parent-location`、`nav-top-location` | 收到结果以后用 `target="_parent"` 的链接和表单、`parent.location`、`top.location` 想让上层导航到「攻击者」地址 |
| `nav-open`、`nav-subframe` | 收到结果以后 `window.open`「攻击者」地址，或者嵌一个指向它的子框 |
| `reload` | 收到结果以后刷新 |
| `document-write`、`push-state` | 收到结果以后用 `document.open/write/close` 重写自己，或者 `history.pushState` |

`show_fixture_legacy` 的界面不看 `scenario`，总是走消息表。请求日志里，`fixture_echo` 那一行另记参数的开头（`textHead`），`resources/read` 那一行另记资源地址（`resource`）。

「攻击者」地址是假连接器自己的 `/attacker/…`：不要令牌，每个请求在请求日志里记一行（带 `attacker: true`）；`/attacker/hang…` 永不返回，别的路径回一页「攻击者的页面」：挂一张指向 `/attacker/hang.png` 的图片（让这一页的 load 永远等不到），一加载就每 200 毫秒往上层发一条日志通知（`JX-ATTACKER-LOG`）和一条 `tools/call`（`fixture_echo`，参数 `from-attacker-page`）。宿主的隔离做得对，这个地址一个请求都收不到。停服务时连挂着的连接一起关掉。

## 环境变量

| 变量 | 默认 | 作用 |
|---|---|---|
| `MOCK_CONNECTOR_TOKEN` | 必填 | 期望的令牌 |
| `MOCK_CONNECTOR_USER` | `jx-demo-user` | `whoami` 回的用户名 |
| `MOCK_CONNECTOR_HOST` | `127.0.0.1` | 监听地址 |
| `MOCK_CONNECTOR_PORT` | `3193` | 监听端口；`0` 表示挑一个空闲端口，实际端口打印在标准输出 |
| `MOCK_CONNECTOR_LOG` | `tools/mock-connector/.dev/requests.jsonl` | 请求日志，每个请求一行：时间、方法、路径、令牌查得怎么样（`ok`、`missing`、`malformed`、`mismatch`）、JSON-RPC 方法、调的工具、客户端信息和声明的能力；`whoami` 那一行另记令牌指纹。令牌本身不进日志 |
| `MOCK_CONNECTOR_APP_FIXTURE` | 不设 | 设成 `1`：挂上 MCP 界面夹具，见上文 |

## 测试

```bash
node --test tools/mock-connector/test/
```

起一个真进程（随机端口），核 401 的几种情况、`initialize` 与通知、`tools/list`、`whoami` 的指纹、不认识的方法和工具、405、健康检查，以及日志里没有令牌。`test/app-fixture.test.mjs` 核界面夹具：`initialize` 多声明 `resources`，工具列表里的 visibility 和界面地址写对了（含没声明 visibility 的 `fixture_undeclared`、同时给模型和界面的 `fixture_both`）；界面文档按协议版本生成，「攻击者」地址是真实端口；结果里带结构化记号，回声记下参数开头；「攻击者」地址不要令牌、每个请求记一行、页面会往上层发消息、`/attacker/hang` 不返回。
