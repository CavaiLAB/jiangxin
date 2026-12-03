# 对话中的 MCP 界面

## 功能介绍

`@jx/mcp-apps` 在 DSH 对话里显示 MCP 服务随工具调用提供的界面，例如 Excalidraw 的图。当前支持本机挂载试用。

## 如何使用

按[本机演示说明](https://github.com/CavaiLAB/jiangxin/blob/main/examples/plugins/README.md#在浏览器里看图)准备 Excalidraw 服务和依赖，在仓库根运行 `examples/plugins/demo-mcp-app.sh`。打开打印的工作区地址，进入演示会话查看图。在调用行点「在右侧打开」可将同一界面放进右栏。

## 代码位置

- 服务登记与宿主接口见 [plugins/mcp-apps/src/index.ts](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/mcp-apps/src/index.ts)。
- 对话界面注册见 [plugins/mcp-apps/src/client/index.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/mcp-apps/src/client/index.tsx)。
- 右栏界面见 [plugins/mcp-apps/src/client/PanelTab.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/mcp-apps/src/client/PanelTab.tsx)。
