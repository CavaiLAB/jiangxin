---
id: JX-QA-009
title: 依赖的自动更新
status: todo
stage: MX
area: QA
wave: 10
priority: P2
type: infra
owner: ""
estimate: 1d
depends: []
refs:
  - docs/12-standards.md#4
  - docs/10-dsh-upgrade.md#3
updated: 2026-12-02
---

## 背景

遵循的标准第 4 节列了依赖的自动更新，两个仓库都没有，排在先补的四项之后。DSH 的版本钉死，按 DSH 更新之后做什么的步骤单独升，不在自动更新的范围里。

## 验收

- [ ] 依赖有自动提出的更新 PR；DSH 与各包里钉 DSH 版本的地方排除在外
- [ ] 写明更新 PR 怎么审、多久合一次
- [ ] 遵循的标准第 4 节的现状跟着改

## 进度日志

- 2026-12-02 claude：创建任务
