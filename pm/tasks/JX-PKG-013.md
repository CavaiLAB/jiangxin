---
id: JX-PKG-013
title: 给 Agent 的生成工具：校验、预览、试发布
status: todo
stage: M3
area: PKG
wave: 8
priority: P1
type: feature
owner: ""
estimate: 5d
depends: [JX-PKG-010, JX-PKG-011]
refs:
  - docs/13-roadmap.md#2.1
  - docs/05-plugin-model.md#7.1
updated: 2026-12-02
---

## 背景

生成工具的后三样：草稿生成以后过校验器，在右侧预览，试发布到本租户（路线第 2.1 节；一切皆插件第 7.1 节的构建闭环）。

## 验收

- [ ] Agent 能对草稿调校验器，结果回到对话里
- [ ] 草稿在 DSH 的右侧由渲染器画出来预览，只对作者本人可见
- [ ] 试发布交到管理端的发布审批（JX-ADM-010）

## 进度日志

- 2026-12-02 claude：创建任务
