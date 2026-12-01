---
id: JX-QA-015
title: 静态安全扫描的现有结果逐条处理，规则与豁免写在仓库里
status: todo
stage: MX
area: QA
wave: 10
priority: P0
type: infra
owner: ""
estimate: 1d
depends: []
refs:
  - docs/12-standards.md#4
  - docs/12-standards.md#3.4
updated: 2026-12-02
---

## 背景

从 JX-QA-002 拆出来。静态安全扫描（CodeQL，`codeql` 工作流）已经在 PR、推到主干时和每周一次跑，有告警不让工作流失败，PR 上新出现的告警由代码扫描的检查标出。现有的结果还没有逐条处理，用哪些规则、哪些结果豁免也没有写在仓库里；CodeQL 不支持在代码里逐条豁免，豁免要另找地方登记。告警的细节不写进公开文件。

## 验收

- [ ] 现有的结果逐条处理：修掉，或者确认是误报并登记
- [ ] 用哪些规则、哪些结果豁免、豁免登记在哪里，写在仓库里
- [ ] 遵循的标准第 3.4、4 节的现状跟着改

## 进度日志

- 2026-12-02 claude：创建任务
