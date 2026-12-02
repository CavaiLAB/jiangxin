---
id: JX-DSK-008
title: 本机联调的端到端脚本改在 Electron 主进程里跑，发往平台的请求走 Chromium 网络栈
status: doing
stage: MX
area: DSK
wave: 7
priority: P1
type: test
owner: "claude"
estimate: 1d
depends: [JX-DSK-007]
refs:
  - apps/desktop/README.md
updated: 2026-12-03
---

## 背景

桌面端本机联调的端到端脚本（`npm run e2e:dev-env`）里，登录状态机和模型中转发往平台的请求用的是 Node 自带的 fetch，走不到壳里的 Chromium 网络栈（`platformFetch`），请求头和应用里的不一样。缺省 User-Agent 里的中文应用名让网关答 502（JX-DSK-007），就是这样漏过去的：请求头这一层没有回归。

让脚本在真的 Electron 主进程里跑，发往平台的请求用壳里的 `platformFetch`，并核对实际发出去的请求头。

## 验收

- [x] `npm run e2e:dev-env` 在 Electron 的主进程里跑：就绪前和壳一样把应用名设成中文的产品名；Electron 的用户数据、会话数据、崩溃转储和日志都在这次新建的临时目录里；不开窗口，不在程序坞里出现
- [x] 登录状态机和模型中转发往平台的请求用壳里的 `platformFetch`，其余步骤不变
- [x] 新增的核对：`platformFetch` 发到本机回显服务的请求，请求头全是 ASCII；经网关的请求没有一个答 502，网关日志里同期新增的「请求头只能是 ASCII」报错数记作旁证
- [x] 对着本机联调环境跑通原有的全部步骤和新的核对；换成改前的 `electron.js` 再跑，新的核对报出问题
- [x] 会话列表的两步只认这次自己的会话（桌面端按身份令牌里的 sid、浏览器按 current），共用环境里别人同时登录同一个账号不让它失败
- [x] `npm test` 与桌面端的覆盖率阈值通过
- [x] 桌面端 README 里 e2e 的说明改准

## 进度日志

- 2026-12-03 claude：创建任务
- 2026-12-03 claude：开始
- 2026-12-03 claude：e2e 改在 Electron 主进程里跑、走 platformFetch，加请求头只含 ASCII 与经网关不答 502 两项核对；对着本机联调环境 18 步全过，换成改前的 electron.js 两项新核对都报出问题；独立复核以后补了信号与收尾；验收打勾，等决定推送
- 2026-12-03 claude：会话列表两步改成只认这次自己的会话（桌面端按身份令牌里的 sid，浏览器按 current）：共用环境里别人的会话曾让这两步失败；改后 18 步全过，反证照样报出问题
- 2026-12-03 antigravity：合入 origin/main 后重跑 e2e:dev-env 确认 5cb1980d 与反证均符合预期（18/18 通过），单测、覆盖率、shell 变量与看板校验全通过，等决定推送
