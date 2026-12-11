---
id: JX-ADM-041
title: 统一算力与推理七页工作台和资源详情交互
status: doing
stage: MX
area: ADM
wave: 10
priority: P0
type: feature
owner: "cody"
estimate: 1d
depends: []
refs:
  - docs/plugins/inference.md
updated: 2026-12-11
---

## 背景

将算力与推理页面统一为现行工作台组件，补齐资源、时序和请求分析，并验收双环境真实数据。

## 验收

- [ ] 七页使用统一工具栏、筛选表格、卡片、抽屉和标准表单。
- [ ] 资源、显存、时序图、追踪、模型副本与额度交互测试通过。
- [ ] 类型、覆盖率、构建和适用 CI 通过并合入。
- [ ] 测试与正式环境逐页浏览器验收，现有推理和语音健康。

- [ ] （待补充）

## 进度日志

- 2026-12-11 cody：创建任务
- 2026-12-11 cody：核对现行工作台、原生资源界面和组件弹层约定，重构七页。
