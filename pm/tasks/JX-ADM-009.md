---
id: JX-ADM-009
title: 管理端对人统一叫工作空间：切换处与模型的开放范围
status: todo
stage: MX
area: ADM
wave: 6
priority: P1
type: fix
owner: ""
estimate: 1d
depends: []
refs:
  - docs/16-design.md#7
  - apps/console/README.md
updated: 2026-12-02
---

## 背景

对人统一叫「工作空间」，「租户」只留在接口和文档里已定；现在管理端的工作空间切换处显示「租户」加编号，模型的开放范围要填租户的 UUID（设计规范第 7 节）。

## 验收

- [ ] 管理端界面上对人一律叫「工作空间」，显示名字，不显示编号
- [ ] 设模型的开放范围时按工作空间的名字选，不让管理员填 UUID
- [ ] 设计规范第 7 节的现状跟着改

## 进度日志

- 2026-12-02 claude：创建任务
