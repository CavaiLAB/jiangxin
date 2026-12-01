---
id: JX-QA-006
title: 无障碍的自动检查进 CI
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
  - docs/12-standards.md#3.9
  - docs/16-design.md#6
  - docs/14-governance.md#6
  - apps/console/auth/README.md
updated: 2026-12-02
---

## 背景

无障碍做到 WCAG 2.2 的 AA 级、CI 里加自动检查已定（设计规范第 6 节）。现在只有认证页的浏览器流程里有 axe，它要 Kun 的本机联调环境，在本机跑，没有进 CI；认证页以外的界面没有自动检查（遵循的标准第 3.9 节）。

## 验收

- [ ] CI 里对认证页与管理端跑自动的无障碍检查，不依赖 Kun 的联调环境
- [ ] 门槛先照设计规范第 6 节的提议：严重与关键问题为零，深浅色、宽窄屏都扫
- [ ] 遵循的标准第 3.9、4 节与协作约定第 6 节的现状跟着改

## 进度日志

- 2026-12-02 claude：创建任务
