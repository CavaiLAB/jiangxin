---
id: JX-DEP-002
title: 企业版与单机版各装哪些组件：出设计
status: todo
stage: MX
area: DEP
wave: 5
priority: P1
type: doc
owner: ""
estimate: 3d
depends: []
refs:
  - docs/04-architecture.md#5
  - docs/04-architecture.md#5.2
  - docs/14-governance.md#10
updated: 2026-12-02
---

## 背景

两套各装哪些组件的清单，延期，要先有设计；单租户怎么装配、对应 Kun 的哪一种 profile，要 Kun 先出方案（总体架构第 5、5.2 节，协作约定第 10 节）。已定的几条：单机版用 Docker Compose，只有 Web 管理端加桌面工作区；托管工作区只在企业版；模型入口在单机版是 Compose 里多一个容器。

## 验收

- [ ] 设计列出两套各装哪些工作负载与组件、差在哪
- [ ] 单租户的装配对应 Kun 的哪种 profile，等 Kun 的方案写进来
- [ ] 写进总体架构第 5 节，标「提议」；要产品负责人定的单列

## 进度日志

- 2026-12-02 claude：创建任务
