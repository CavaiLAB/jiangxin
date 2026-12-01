---
id: JX-WEB-007
title: Agent 工作区接上平台：实例经 MCP 路由以智能体主体调平台的只读能力（匠心这一侧）
status: todo
stage: M1
area: WEB
wave: 7
priority: P1
type: feature
owner: ""
estimate: 5d
depends: []
refs:
  - docs/13-roadmap.md#2.1
  - docs/09-dsh-integration.md#6.2
  - docs/04-architecture.md#4
updated: 2026-12-02
---

## 背景

里程碑 M1 要三样东西各自先打通再合起来演示：智能体主体、MCP 路由、Agent 工作区接上平台（路线第 2.1 节）。实例里的 Agent 调平台的能力一律经 MCP 路由，以智能体主体、带委托链调用，权限判定在 Kun；智能体主体与 MCP 路由在 Kun 一侧还没有（DSH 与企业级平台的对接第 6.2 节）。

## 验收

- [ ] 托管实例与桌面端的 DSH 配上平台的 MCP 路由，能列出并调用授给它的只读能力
- [ ] 调用带着这个人的委托；没权限的人来问被拒绝并留审计，对上 M1 的完成标志
- [ ] DSH 与企业级平台的对接第 6.2 节的现状跟着改

## 进度日志

- 2026-12-02 claude：创建任务
