# Excalidraw 样板插件

演示不要登录、地址因部署而异的连接器怎么接：开源的 Excalidraw MCP 服务，自己部署；加一个技能 `excalidraw-diagram`，画架构图、流程图、部署图。

| 文件 | 内容 |
|---|---|
| `.claude-plugin/plugin.json` | 清单 |
| `.mcp.json` | 远程服务 `excalidraw`，`type: http`。地址是占位的示例域名，导入时用 `--url excalidraw=<地址>` 换成实际部署的地址 |
| `skills/excalidraw-diagram/SKILL.md` | 技能：先 `read_me` 拿元素格式，按「相机、标题、背景区块、节点和连线」的顺序组装元素，调 `create_view` 出图，改图从检查点接着画 |
| `skills/excalidraw-diagram/references/layered-architecture.json` | 参考例子：一张三层架构图的元素数组，`run-local.sh` 用它调 `create_view` |

## 服务端

上游项目是 [excalidraw/excalidraw-mcp](https://github.com/excalidraw/excalidraw-mcp)（`package.json` 里写的许可是 MIT），本仓库不带它的代码。本机试用钉在 v0.3.2，检出和构建的步骤见 [examples/plugins/](../README.md) 的「前提」。构建好以后：

```bash
cd upstream/excalidraw-mcp && PORT=3001 node dist/index.js
```

端点是 `http://<主机>:<端口>/mcp`，Streamable HTTP，不要登录。要注意两点：

- 上游的入口监听所有网卡，没有参数可以只听本机。在共用的机器上，要么挡在防火墙或反向代理后面，要么像 `run-local.sh` 那样用一段预加载代码把它限制在 `127.0.0.1`。
- 检查点（每张图的状态）写在系统临时目录下的 `excalidraw-mcp-checkpoints/`。`run-local.sh` 把它的 `TMPDIR` 指到状态目录里，免得留在系统临时目录。

上游的界面要从 esm.sh 取 React、Excalidraw 这些模块和样式、字体，断网时起不来。[`offline/`](offline/README.md) 放了一份对 v0.3.2 的小补丁和构建脚本：界面打成不加载外部地址的单文件，字体由连接器自己提供，不注册 `export_to_excalidraw`。

## 服务端的工具

| 工具 | 是什么 |
|---|---|
| `read_me` | 元素格式、配色表、相机规则 |
| `create_view` | 画图，返回检查点编号。带一个界面资源 `ui://excalidraw/mcp-app.html`，能显示这种界面的宿主会把图画出来 |
| `export_to_excalidraw`、`save_checkpoint`、`read_checkpoint` | 服务端标成只给界面调用（`_meta.ui.visibility: ["app"]`）。`export_to_excalidraw` 会把图上传到 excalidraw.com，不出网的构建里不注册 |

DSH 0.2.2-rc.5 不显示这种界面，也不认「只给界面调用」的标记：后三个工具和前两个一样出现在模型的工具列表里。技能里写明了不要调它们，并要求模型用文字说明图里画了什么。界面资源在 DSH 里是什么样子，见 [实测记录](../mcp-app-observation.md)。
