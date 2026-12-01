---
id: JX-PKG-018
title: 实例里面的事要不要送到平台：出设计
status: todo
stage: MX
area: PKG
wave: 7
priority: P2
type: doc
owner: ""
estimate: 2d
depends: []
refs:
  - docs/09-dsh-integration.md#7.2
  - docs/14-governance.md#10
updated: 2026-12-02
---

## 背景

实例里面的事（对话、工具调用、跑过的命令）现在只在实例自己的状态目录里；要不要送到平台、送哪些、怎么送，延期，要先有设计。提议过一个做审计的插件包（提议名 `enterprise-audit`），没有建（DSH 与企业级平台的对接第 7.2 节，协作约定第 10 节）。

## 验收

- [ ] 设计写清送哪些、怎么送、平台一侧由谁存，托管实例与桌面端各有什么不同
- [ ] 写进 DSH 与企业级平台的对接第 7.2 节，标「提议」；要产品负责人定的单列

## 进度日志

- 2026-12-02 claude：创建任务
