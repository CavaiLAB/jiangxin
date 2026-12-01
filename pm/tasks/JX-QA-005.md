---
id: JX-QA-005
title: 外联检查改成自动判定并进 CI
status: todo
stage: MX
area: QA
wave: 10
priority: P1
type: test
owner: ""
estimate: 3d
depends: []
refs:
  - tests/egress/README.md
  - docs/14-governance.md#6
  - docs/10-dsh-upgrade.md#6
updated: 2026-12-02
---

## 背景

外联检查在不通外网的容器网络里看实例想连哪些地址。现在要 Docker，还要人对照说明里的「期望」判断（DSH 更新之后做什么第 6 节第 6 项）。协作约定第 6 节定了它要接进 CI。

## 验收

- [ ] 检查自己对照期望给出通过或不通过，不再要人看输出
- [ ] 改到 `distribution/`、`tests/egress/` 的 PR 上 CI 跑它
- [ ] 外联检查的说明与协作约定第 6 节的现状跟着改

## 进度日志

- 2026-12-02 claude：创建任务
