# Excalidraw 绘图示例

## 功能介绍

这个社区插件样板包含绘图技能和 Excalidraw MCP 服务声明。服务生成视图和检查点，装有对话界面插件的工作区可以直接显示图。

## 如何使用

按[服务准备与导入说明](https://github.com/CavaiLAB/jiangxin/blob/main/examples/plugins/README.md)启动自托管的 Excalidraw 服务，导入 `examples/plugins/excalidraw` 时用 `--url excalidraw=<服务地址>` 指向它的 `/mcp` 端点。加载补丁后，在对话里描述要画的流程。要直接在对话里看图，参照[对话中的 MCP 界面](mcp-apps.md)。

## 代码位置

- 服务声明见 [examples/plugins/excalidraw/.mcp.json](https://github.com/CavaiLAB/jiangxin/blob/main/examples/plugins/excalidraw/.mcp.json)。
- 绘图技能见 [examples/plugins/excalidraw/skills/excalidraw-diagram/SKILL.md](https://github.com/CavaiLAB/jiangxin/blob/main/examples/plugins/excalidraw/skills/excalidraw-diagram/SKILL.md)。
