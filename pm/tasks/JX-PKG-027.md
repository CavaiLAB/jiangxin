---
id: JX-PKG-027
title: 在 Chromium 以外的浏览器和桌面壳里核对 @jx/mcp-apps 的隔离
status: todo
stage: MX
area: PKG
wave: 7
priority: P1
type: test
owner: ""
estimate: 2d
depends: []
refs:
  - plugins/mcp-apps/README.md
  - docs/05-plugin-model.md#6
updated: 2026-12-02
---

## 背景

从 JX-PKG-025 拆出来。`@jx/mcp-apps` 把 MCP 服务带的界面放进同主机的沙箱代理页加 srcdoc 内框，靠两条浏览器行为管住界面：srcdoc 文档继承代理页的 CSP，代理页的 `frame-src` 管内框往哪里导航。往外导航、往外发请求被拦下，现在只在无头 Chromium 里实测过（`examples/plugins/run-local.sh` 的 mcp-app 阶段）。换了浏览器内核这两条要重测；这个插件进发行目录以前也要先有这一步的结论。

## 验收

- [ ] Firefox、Safari（WebKit）里跑一遍往外导航和往外发请求的那组检查，结果记进 `plugins/mcp-apps/README.md` 的「已知的限制」
- [ ] 桌面壳里的浏览器内核跑同一组检查
- [ ] 哪个内核里有管不住的，写明是哪一条、后果是什么、要不要换隔离办法

## 进度日志

- 2026-12-02 claude：创建任务，从 JX-PKG-025 没做完的一条拆出来
