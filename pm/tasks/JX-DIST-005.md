---
id: JX-DIST-005
title: 第一次升级 DSH
status: todo
stage: MX
area: DIST
wave: 7
priority: P2
type: infra
owner: ""
estimate: 3d
depends: []
refs:
  - docs/10-dsh-upgrade.md#1
  - docs/10-dsh-upgrade.md#3
  - distribution/README.md
updated: 2026-12-02
---

## 背景

DSH 从放进仓库起钉的就是 `0.2.2-rc.5`，还没有真的升过一次；DSH 更新之后做什么的步骤是照现有的说明和脚本排出来的，第一次升级时要边做边改那一篇。什么时候升照第 3 节：只跟 rc，一条线升一次，最多落后一条线。

## 验收

- [ ] 到点以后照第 1 节的清单升到目标版本，第 6 节的检查逐项过
- [ ] 升级单独成一个改动，不和功能混在一起
- [ ] DSH 更新之后做什么照实际的做法改，留一份升级记录

## 进度日志

- 2026-12-02 claude：创建任务
