---
id: JX-ADM-013
title: 额度与积分的管理界面
status: todo
stage: MX
area: ADM
wave: 6
priority: P2
type: feature
owner: ""
estimate: 5d
depends: []
refs:
  - docs/04-architecture.md#2.2
updated: 2026-12-02
---

## 背景

额度与积分的规则已定：积分按租户开关，周期可选日、周、月，按模型组计，租户管理员设每人的默认额度，多租户版由平台给租户封顶（总体架构第 2.2 节）。记用量是模型服务接着要做的一件，在 Kun 一侧还没有；这里做管理端的界面。

## 验收

- [ ] 管理端里能开关积分、选周期、设每人的默认额度与租户的封顶
- [ ] 看得到用量与剩余的额度
- [ ] 数字都取自 Kun 的计量与额度接口，管理端不另算

## 进度日志

- 2026-12-02 claude：创建任务
