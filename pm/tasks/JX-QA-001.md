---
id: JX-QA-001
title: 全仓库的密钥扫描进 CI
status: done
stage: MX
area: QA
wave: 10
priority: P0
type: infra
owner: "claude"
estimate: 1d
depends: []
refs:
  - docs/12-standards.md#4
  - docs/12-standards.md#3.4
  - docs/14-governance.md#6
updated: 2026-12-02
---

## 背景

遵循的标准第 4 节：先补的四项检查已定，全仓库的密钥扫描是其中一项，匠心现在没有。能自动查的都进 CI，也已定。

## 验收

- [x] 每个 PR 扫一遍改动里的密钥形态，命中就失败
- [x] 主干现有的内容扫一遍，结果逐条处理；误报写进白名单并注明理由
- [x] 遵循的标准第 3.4、4 节与协作约定第 6 节的现状跟着改

## 进度日志

- 2026-12-02 claude：创建任务
- 2026-12-02 claude：gitleaks 接进 checks 工作流：每个 PR 扫当前提交可达的全部历史，命中就失败；主干现有内容扫过，两处误报写进 .gitleaks.toml 并注明理由；文档跟着改。还没在 GitHub 上跑过
- 2026-12-02 claude：开 PR #130
- 2026-12-02 claude：已合入 PR #130
