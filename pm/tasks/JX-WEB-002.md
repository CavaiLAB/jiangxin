---
id: JX-WEB-002
title: 托管工作区的过渡实现：工作区服务按名单路由，接 Kun 的模型服务
status: done
stage: MX
area: WEB
wave: 7
priority: P1
type: feature
owner: ""
estimate: 5d
depends: []
refs:
  - services/workspace/README.md
  - apps/web/README.md
  - docs/09-dsh-integration.md#4.2
updated: 2026-12-02
---

## 背景

工作区服务用 Kun 的登录组件认人，把成员送到部署时按名单预先分配的实例（普通容器），按成员身份读模型目录、发起对话。这是过渡做法，不是定案；托管实例跑在 CubeSandbox 里才是已定的（DSH 与企业级平台的对接第 4.2 节）。补登。

## 验收

- [x] 浏览器登录以后，工作区服务按租户与成员找到实例，转发网页与 WebSocket
- [x] 实例从 Kun 取开放的模型并用成员身份调用，平台凭据只在 Kun
- [x] `workspace` 工作流在 PR 上构建工作区服务与实例镜像并冒烟

## 进度日志

- 2026-12-02 claude：补登已完成的工作：随 PR #89 合入；完成。过渡的实现，不是定案，接下来见 JX-SBX-003、JX-WEB-006
