---
id: JX-QA-002
title: 静态安全扫描进 CI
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
  - docs/12-standards.md#3.4
updated: 2026-12-02
---

## 背景

遵循的标准第 4 节：静态安全扫描是先补的四项检查之一，两个仓库都还没有。匠心这边要覆盖前端工作区、桌面壳与工作区服务的代码。

## 验收

- [ ] 扫描在 PR 上跑，覆盖前端工作区、桌面壳与工作区服务
- [ ] 现有的结果逐条处理或登记，规则与豁免写在仓库里
- [ ] 遵循的标准第 3.4、4 节与协作约定第 6 节的现状跟着改

## 进度日志

- 2026-12-02 claude：创建任务
