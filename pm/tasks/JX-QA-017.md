---
id: JX-QA-017
title: 许可白名单覆盖工作区服务的 NuGet 依赖
status: todo
stage: MX
area: QA
wave: 10
priority: P2
type: infra
owner: ""
estimate: 1d
depends: [JX-QA-003]
refs:
  - docs/12-standards.md#3.5
  - services/workspace/README.md
updated: 2026-12-02
---

## 背景

许可白名单的检查查了根 pnpm 工作区、distribution/ 与 apps/desktop/ 三棵依赖树（JX-QA-003），工作区服务的 NuGet 依赖还没有查（遵循的标准第 3.5 节「还缺」）。

## 验收

- [ ] `services/workspace/` 的 NuGet 依赖按同一份白名单查许可，进产品的不合规就失败
- [ ] 现有依赖过一遍，例外逐条写明理由
- [ ] 遵循的标准第 3.5 节的「还缺」跟着改

## 进度日志

- 2026-12-02 claude：创建任务
