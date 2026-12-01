---
id: JX-PKG-017
title: DSH 里显示剩余的额度，剩一成时提醒
status: todo
stage: MX
area: PKG
wave: 7
priority: P2
type: feature
owner: ""
estimate: 2d
depends: []
refs:
  - docs/09-dsh-integration.md#5.2
  - docs/04-architecture.md#2.2
updated: 2026-12-02
---

## 背景

计量与额度在平台一侧按人、按租户算；DSH 里显示剩余的额度，剩一成时提醒，已定（DSH 与企业级平台的对接第 5.2 节）。记用量在 Kun 一侧还没有。

## 验收

- [ ] DSH 里看得到这个人当前模型组的剩余额度
- [ ] 剩一成时提醒；额度用完时，提示说清可以换哪个还有额度的模型
- [ ] 数字取自平台，不靠实例自己算

## 进度日志

- 2026-12-02 claude：创建任务
