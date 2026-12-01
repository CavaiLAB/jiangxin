---
id: JX-WEB-009
title: 工作区服务自己记什么、存在哪：出设计
status: todo
stage: MX
area: WEB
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

工作区这条流量不经过 Kun 的网关，谁进了工作区、实例什么时候起停，要由工作区服务自己记；记什么、存到哪，延期，要先有设计（DSH 与企业级平台的对接第 7.2 节，协作约定第 10 节）。

## 验收

- [ ] 设计写清记哪些事件、存在哪、保留多久、谁能看
- [ ] 写进 DSH 与企业级平台的对接第 7.2 节，标「提议」；要产品负责人定的单列

## 进度日志

- 2026-12-02 claude：创建任务
