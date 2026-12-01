---
id: JX-WEB-003
title: 工作区服务改回装 Kun 发布的包
status: todo
stage: MX
area: WEB
wave: 7
priority: P1
type: infra
owner: ""
estimate: 2d
depends: []
refs:
  - services/workspace/README.md
  - docs/15-packages.md#2.1
  - docs/14-governance.md#1
updated: 2026-12-02
---

## 背景

两个仓库之间不做跨仓库的源码引用已定；工作区服务构建时临时直接引用 Kun 的源码检出，因为它要的几个 Kun 包还没有发版（包与应用的去向第 2.1 节，协作约定第 1 节）。Kun 发版以后改回按钉住的版本装发布的包。

## 验收

- [ ] 工作区服务按钉住的版本装 Kun 发布的包，构建不再要 Kun 的源码检出
- [ ] `workspace` 工作流去掉检出 Kun 源码的那一步
- [ ] 工作区服务的说明、协作约定第 1 节与包与应用的去向第 2.1 节里临时例外的说法跟着改

## 进度日志

- 2026-12-02 claude：创建任务
