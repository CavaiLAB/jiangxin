---
id: JX-QA-002
title: 静态安全扫描进 CI
status: done
stage: MX
area: QA
wave: 10
priority: P0
type: infra
owner: "claude"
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

- [x] 扫描在 PR 上跑，覆盖前端工作区、桌面壳与工作区服务
- [x] 遵循的标准第 3.4、4 节与协作约定第 6 节的现状跟着改

## 进度日志

- 2026-12-02 claude：创建任务
- 2026-12-02 claude：CodeQL 接进 codeql 工作流：JavaScript/TypeScript 与 C# 都不构建，PR、主干和每周一次，有告警不让工作流失败；C# 引用的 Kun 类型解析不到。差：现有结果没有逐条处理，也没有在仓库里写规则与豁免（CodeQL 不支持在代码里逐条豁免，怎么处理要人定），告警细节不写进公开文件。还没在 GitHub 上跑过
- 2026-12-02 claude：已合入 PR #130；拆为 JX-QA-015：现有结果的逐条处理、规则与豁免挪过去，这里的验收只留已交付的两条
