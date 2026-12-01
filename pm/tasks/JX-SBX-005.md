---
id: JX-SBX-005
title: 托管实例怎么隔离、凭据怎么保管：出设计
status: todo
stage: MX
area: SBX
wave: 7
priority: P2
type: doc
owner: ""
estimate: 3d
depends: []
refs:
  - docs/14-governance.md#10
  - docs/09-dsh-integration.md#4.2
  - docs/03-product.md#9
updated: 2026-12-02
---

## 背景

托管实例怎么隔离、凭据怎么保管，延期，要先有设计（协作约定第 10 节，产品形态第 9 节）。现在仓库里的过渡实现每人一个普通容器、一个私有网络，不是定案。

## 验收

- [ ] 设计写清实例之间、实例与平台之间怎么隔开，给实例的凭据怎么发、存、轮换、收回
- [ ] 写进 DSH 与企业级平台的对接，标「提议」；要产品负责人定的单列

## 进度日志

- 2026-12-02 claude：创建任务
