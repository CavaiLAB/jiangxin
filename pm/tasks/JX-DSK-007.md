---
id: JX-DSK-007
title: 桌面端发往平台的请求改用只含 ASCII 的 User-Agent
status: review
stage: MX
area: DSK
wave: 7
priority: P1
type: fix
owner: "claude"
estimate: 0.5d
depends: [JX-DSK-003]
refs:
  - apps/desktop/README.md
  - docs/09-dsh-integration.md#5.2
updated: 2026-12-03
---

## 背景

桌面端登录平台以后，经平台网关调的接口（模型目录、对话、能力目录）都失败，网关答 502，界面里列不出平台开放的模型。原因是壳发往平台的请求带着 Electron 缺省的 User-Agent，里面有中文的应用名；网关把请求转给后面的服务时，它的 HTTP 客户端只收 ASCII 的请求头，整个请求作废。直连身份服务的请求（换令牌）不经过转发，所以登录本身是通的。

单测、冒烟和本机联调的端到端脚本里，登录状态机和中转用的都是 Node 自带的 fetch，走不到壳里的 Chromium 网络栈，所以没有发现。

## 验收

- [x] 壳发往平台的请求（换令牌、能力目录、模型中转）都带只含 ASCII 的 User-Agent，形如 `JiangxinDesktop/<版本> Electron/<版本>`，版本取应用与 Electron 的版本号
- [x] 拼 User-Agent 和包装请求的逻辑不依赖 Electron，有单测：只含 ASCII、带版本号、每个请求都带上、调用的一方改不了 Cookie 与缓存的设置
- [x] 在真的 Electron 里经 Chromium 网络栈对着本机联调环境走一遍：登录、列出平台开放的模型、对话成功，网关不再报非 ASCII 的请求头
- [x] `npm test` 与桌面端的覆盖率阈值通过；`e2e:dev-env` 通过
- [x] 桌面端 README 写清 User-Agent，以及冒烟与端到端脚本走不到 Chromium 网络栈这一点

## 进度日志

- 2026-12-03 claude：创建任务
- 2026-12-03 claude：开始
- 2026-12-03 claude：修复与单测；改前在 Electron 里对着本机联调环境复现了 502，改后登录、列模型、对话都通，e2e:dev-env 通过；验收打勾，等决定推送
- 2026-12-03 claude：开 PR #145
