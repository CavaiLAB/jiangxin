# MCP App 在 DSH 里是什么样（实测）

实测记录，2026-12-02。DSH 0.2.2-rc.5（它的 MCP 客户端用 MCP SDK 2.2.0），开源版 Excalidraw MCP v0.3.2（提交 `a617657`），Node 26.12.1，macOS。只记看到的现象，不讨论界面该怎么显示。

数据来源：

- `run-local.sh` 的 `positive` 阶段：假模型带 `MOCK_MODEL_LOG_BODY=1`，日志里有 DSH 发给模型的工具定义和工具结果全文；摘要在 `results/positive.json` 的 `facts`。
- `probe-mcp-app.mjs`：绕开 DSH，直接对 Excalidraw 发 JSON-RPC，结果在 `results/mcp-app-probe.json`。
- 对照 DSH 的源码：`node_modules/@deepseek-ai/dsh-mcp-client/src/tools.ts`、`connection.ts`。

## 服务端声明了什么（直接发 JSON-RPC）

- `initialize`：协议版本 2025-11-25，服务端能力 `tools`、`resources`，无状态（不发会话号），回复用 SSE。
- `tools/list`：五个工具。
  - `create_view`：`_meta.ui.resourceUri` 是 `ui://excalidraw/mcp-app.html`，另有旧写法的平铺键 `_meta["ui/resourceUri"]`，值相同；`annotations.readOnlyHint: true`。
  - `read_me`：`annotations.readOnlyHint: true`，没有 `_meta`。
  - `export_to_excalidraw`、`save_checkpoint`、`read_checkpoint`：`_meta.ui.visibility: ["app"]`，即只给界面调用。
- `tools/call create_view`：`content` 里一段文字（开头是 `Diagram displayed! Checkpoint id: "<检查点编号>".`），另有 `structuredContent: { checkpointId }`；结果里没有 `_meta`。
- `resources/list`：一个资源，`ui://excalidraw/mcp-app.html`，`mimeType: text/html;profile=mcp-app`。
- `resources/read`：一整个 HTML 文件，440475 字节（脚本打包在里面）；`_meta.ui` 里有 `csp`（`resourceDomains`、`connectDomains` 都是 `https://esm.sh`）、`prefersBorder: true`、`permissions.clipboardWrite`。

客户端分两种身份各走一遍：不声明界面能力（`capabilities: {}`），和声明界面能力（`capabilities.extensions["io.modelcontextprotocol/ui"]`，`mimeTypes: ["text/html;profile=mcp-app"]`）。上面五项两遍完全相同（`differences: []`）：服务端不看客户端声明的能力，`_meta`、只给界面调用的工具、界面资源都照样给，怎么用全看宿主。

## DSH 怎么连

DSH 的客户端先发 `server/discover`（请求头 `MCP-Protocol-Version: 2026-07-28`），服务端不认就退回 `initialize`，协商到 2025-11-25。`initialize` 里的客户端能力是空对象，不声明界面能力（`connection.ts` 写死 `capabilities: {}`；握手顺序取自假连接器的请求日志，用的是同一个客户端）。

## `create_view` 在 DSH 里

1. **在工具列表里**，名字是 `mcp__excalidraw__create_view`。DSH 给模型的定义只有 `name`、`description`、`parameters` 三个键，没有 `_meta`、`title`、`annotations`，全文里也没有 `ui://`。
2. **`_meta` 没有留在 DSH 的工具注册表里。** 客户端登记工具时只取名字、描述、`inputSchema`、`outputSchema`（`tools.ts` 的 `syncTools` 和 `createMcpToolDefinition`）；完整的工具对象只在调用时作为 `toolDefinition` 交给 SDK，用来校验结果。DSH 的其他部分，包括界面，拿不到界面资源的地址。
3. **只给界面调用的三个工具也登记了**，模型看得到、也调得了。其中 `export_to_excalidraw` 会把图上传到 excalidraw.com。
4. **回给模型的是 `content` 里的文字**，原样照转：`Diagram displayed! Checkpoint id: "<检查点编号>".`，后面是改图的提示，其中让模型先调 `read_widget_context`，DSH 没有这个工具。`structuredContent` 留在 DSH 的工具结果里，但交给模型的只有 `content` 的文字（`tools.ts` 的 `render`）。
5. 工具注册表里没有界面资源的地址，DSH 的界面无从知道该显示哪个资源。这次没有在浏览器里看界面。

## `dsh-mcp-resources` 能不能列出、读到 `ui://` 资源

能。

- 系统提示里有一行列出可以查资源的服务：`["excalidraw","github","mock-connector"]`。没连上的服务也在里面：凭据库里没有令牌时，GitHub 和假连接器照样列着。
- `list_mcp_resources`（`server: "excalidraw"`）回 `{"resources":[{"name":"ui://excalidraw/mcp-app.html","uri":"ui://excalidraw/mcp-app.html","mimeType":"text/html;profile=mcp-app"}]}`。
- `read_mcp_resource`（`server: "excalidraw"`，`uri: "ui://excalidraw/mcp-app.html"`）回 `contents[0]` 的 JSON：`uri`、`mimeType`、`_meta.ui` 和 HTML 全文。结果太大，DSH 只给模型前面约 5 万字（这次 49932 个字符），后面附一句 `(Omitted 403863 bytes. Full formatted result stored at: <临时目录>/… …)`。完整的结果存在 `$TMPDIR/dsh-spill-*/session-*/` 下的一个文件里，那是系统临时目录，不在 DSH 的状态目录里；`run-local.sh` 把 DSH 的 `TMPDIR` 指到了状态目录下。

## 复现

```bash
examples/plugins/run-local.sh
node -e 'console.log(require("./distribution/.dev/plugin-sample/results/positive.json").facts)'
node -e 'console.log(JSON.stringify(require("./distribution/.dev/plugin-sample/results/mcp-app-probe.json").differences))'
```

单独探一个正在跑的 MCP 服务：`node examples/plugins/probe-mcp-app.mjs --url http://127.0.0.1:3001/mcp`。

## 装上 `@jx/mcp-apps` 以后：现在显示得出来

2026-12-02 补记。上面几节是不装插件时的实测，原样保留。装上 [`@jx/mcp-apps`](../../plugins/mcp-apps/README.md)（导入器用 `--mcp-apps` 方式，服务交给它登记）以后，同样的 `create_view` 在对话里显示成 Excalidraw 的界面：

- **界面资源的地址从哪来**：DSH 的工具注册表里仍然没有 `_meta`（上面第 2 条没变）。插件用同一份服务条目另建一条「界面用的连接」，在 `initialize` 里声明界面能力，自己拉带 `_meta` 的工具列表、读界面资源，建一份目录：哪些工具带界面、界面要哪些外部域名。
- **显示在哪里**：DSH 的工具调用插槽 `tool.call.toolview`，按工具名 `mcp__excalidraw__create_view` 注册一个视图。标题行是「excalidraw 的界面 · create_view」，和通用的工具行一个样子；下面是 iframe，模型还在写入参时就挂上，看得到图一点点画出来。
- **隔离**：iframe 只带 `sandbox="allow-scripts"`，插件的路由下发的是一个极小的代理页，响应头的 CSP 以 `sandbox allow-scripts` 打头、`frame-src 'none'`，框里的 `window.origin` 是 `"null"`；代理页用 srcdoc 建一个同样带 `sandbox="allow-scripts"` 的内框放界面文档，只在宿主页和内框之间转发消息，内框继承代理页的 CSP。CSP 只放开允许名单里的 `https://esm.sh`；名单为空时界面起不来，页面上提示要放开哪个地址。界面往外导航、发请求都被拦下（只在 Chromium 里测过，细节见插件 README 的「已知的限制」）。
- **只给界面调用的三个工具**（上面第 3 条）：模型的工具列表里没有了，模型硬调也被拒；它们声明成了只给界面，所以界面能调 `save_checkpoint`、`read_checkpoint`（这次调用有了成功的结果以后才行），`export_to_excalidraw` 在样板配置的禁止名单里，界面也调不动，不会把图传到 excalidraw.com。
- **结果**：回给模型的还是 `content` 里的文字（上面第 4 条没变）。插件在执行当场截下完整结果（含 `structuredContent: { checkpointId }`）交给界面；刷新页面、DSH 重启以后历史里照样画得出来（Excalidraw 靠入参就能画），重启以后界面只拿到文字。
- **轮次折叠**：这一轮做完以后，DSH 把它折叠起来，要点开「已完成，用时 N 秒」和「已调用工具」才看得到图。

复现和逐项的检查：`examples/plugins/run-local.sh` 的 mcp-app 阶段（结果在 `results/mcp-app-*.json`）；在浏览器里亲眼看：见 [README.md](README.md#在浏览器里看图)。
