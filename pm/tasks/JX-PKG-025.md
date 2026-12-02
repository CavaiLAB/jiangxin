---
id: JX-PKG-025
title: 在 DSH 的对话里显示 MCP 服务带的界面（@jx/mcp-apps）
status: done
stage: MX
area: PKG
wave: 7
priority: P1
type: feature
owner: "claude"
estimate: 5d
depends: []
refs:
  - docs/05-plugin-model.md#6
  - plugins/mcp-apps/README.md
updated: 2026-12-02
---

## 背景

模型调用带界面的 MCP 工具时，对话里这一条调用显示成服务提供的界面（MCP Apps 规范）。不改 DSH 的源码，只用插件接口、插槽和配置；界面放进沙箱，宿主一半把关界面能调的工具，只给界面调用的工具不让模型碰。只在本机挂载试用，不进发行目录。

## 验收

- [x] 宿主一半替配置里的服务向 DSH 登记、另建界面用的连接、截下完整结果；浏览器一半在 `tool.call.toolview` 插槽里显示界面，显示不了时给退路提示和文字结果
- [x] 隔离：界面放进同主机的沙箱代理页加 srcdoc 内框；往外导航、往外发请求在无头 Chromium 里实测被拦下
- [x] 界面代调工具：只给界面的工具缺省放行，别的要点名；调用有成功的结果以前、界面放开了 frame 域名时一律不行
- [x] 只给界面调用的工具从模型那里拿掉、guard 拒绝；服务名互为前缀时不认错
- [x] `pnpm --filter @jx/mcp-apps check` 通过，覆盖率阈值登记；`examples/plugins/run-local.sh` 的 mcp-app 阶段通过

## 进度日志

- 2026-12-02 claude：创建任务
- 2026-12-02 claude：开始：认领
- 2026-12-02 claude：合了主干，pnpm --filter @jx/mcp-apps check 与覆盖率阈值、run-local.sh 的 mcp-app 阶段都过；隔离只在无头 Chromium 里测过
- 2026-12-02 claude：开 PR #133
- 2026-12-02 claude：已合入 PR #133；拆为 JX-PKG-027：在 Chromium 以外的浏览器和桌面壳里核对隔离挪过去，这里的验收只留已交付的几条
