---
id: JX-ADM-007
title: 模型的开放范围补上角色一级（管理端这一半）
status: todo
stage: MX
area: ADM
wave: 6
priority: P1
type: feature
owner: ""
estimate: 2d
depends: []
refs:
  - docs/04-architecture.md#2.2
  - docs/09-dsh-integration.md#5.3
  - apps/console/README.md
updated: 2026-12-02
---

## 背景

模型开放按租户、按角色两级，命中任意一条就可用；现在只做了租户一级，角色一级要补上（总体架构第 2.2 节）。Kun 一侧的判定与接口随之改，这里做管理端的那一半。

## 验收

- [ ] 模型服务页能按角色设开放范围，和租户一级并列
- [ ] 管理端说明与总体架构第 2.2 节的现状跟着改

## 进度日志

- 2026-12-02 claude：创建任务
