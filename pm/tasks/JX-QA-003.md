---
id: JX-QA-003
title: 许可白名单检查进 CI
status: todo
stage: MX
area: QA
wave: 10
priority: P0
type: infra
owner: ""
estimate: 2d
depends: []
refs:
  - docs/12-standards.md#4
  - docs/12-standards.md#3.5
  - docs/14-governance.md#8
updated: 2026-12-02
---

## 背景

遵循的标准第 4 节：许可白名单是先补的四项检查之一。第三方组件保留各自的许可已定（协作约定第 8 节）。匠心的依赖分在几处：根 pnpm 工作区，`distribution/` 与 `apps/desktop/` 用 npm，工作区服务用 NuGet。

## 验收

- [ ] 写下允许的许可清单，交付出去的依赖里出现清单外的许可时 CI 失败
- [ ] 覆盖根 pnpm 工作区、`distribution/`、`apps/desktop/` 与 `services/workspace/` 的依赖
- [ ] 现有依赖过一遍，例外逐条写明理由
- [ ] 遵循的标准第 3.5、4 节的现状跟着改

## 进度日志

- 2026-12-02 claude：创建任务
- 2026-12-02 claude：脚本与工作流已写好、未合入，等定放行哪些许可
