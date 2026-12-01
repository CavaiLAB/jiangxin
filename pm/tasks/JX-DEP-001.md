---
id: JX-DEP-001
title: 建 deploy/：产品的部署清单，一套，企业版与单机版共用
status: todo
stage: MX
area: DEP
wave: 5
priority: P1
type: infra
owner: ""
estimate: 3d
depends: []
refs:
  - docs/04-architecture.md#5.4
  - docs/15-packages.md#2.4
  - README.md
updated: 2026-12-02
---

## 背景

产品的部署清单放本仓库的 `deploy/`，只有一套，企业版与单机版共用，跟着产品版本打标签；各环境的差异留在部署仓库（总体架构第 5.4 节）。目录还没有建。

## 验收

- [ ] `deploy/` 建起来，写明结构、怎么打标签、哪些差异留给各环境
- [ ] 清单里不放密钥与内部地址，凭据只写引用
- [ ] 包与应用的去向第 2.4 节里 `deploy/` 的状态跟着改

## 进度日志

- 2026-12-02 claude：创建任务
