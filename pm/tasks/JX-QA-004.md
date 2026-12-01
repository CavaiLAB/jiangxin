---
id: JX-QA-004
title: 桌面壳的单测进 CI
status: todo
stage: MX
area: QA
wave: 10
priority: P1
type: infra
owner: ""
estimate: 1d
depends: []
refs:
  - docs/14-governance.md#6
  - docs/12-standards.md#4
  - apps/desktop/README.md
updated: 2026-12-02
---

## 背景

协作约定第 6 节定了本机跑的检查要接进 CI，桌面壳的单测是其中一项，现在只在本机跑。桌面壳的单测不需要先装依赖（见 `AGENTS.md` 的「产品的代码」）。

## 验收

- [ ] 改到 `apps/desktop/` 的 PR 上跑桌面壳的单测；只能在 macOS 上跑的用例写明原因并单独标出
- [ ] 协作约定第 6 节与遵循的标准第 3.3、4 节的现状跟着改

## 进度日志

- 2026-12-02 claude：创建任务
