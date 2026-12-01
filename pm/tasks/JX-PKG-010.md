---
id: JX-PKG-010
title: 表单与详情的渲染器
status: todo
stage: M3
area: PKG
wave: 8
priority: P1
type: feature
owner: ""
estimate: 5d
depends: []
refs:
  - docs/13-roadmap.md#2.1
  - docs/05-plugin-model.md#7
  - docs/16-design.md#5
updated: 2026-12-02
---

## 背景

智能体生成的应用，界面只能是数据描述，由平台的渲染器画；渲染器归匠心（一切皆插件第 7、8 节）。表单、列表与控件的 Schema 在 Kun 已有草案；M3 要表单、列表与详情的渲染器（路线第 2.1 节）。

## 验收

- [ ] 照 Kun 的表单 Schema 草案画出表单：能填、能校验、能提交
- [ ] 同一份描述画出只读的详情
- [ ] 用 DSH 原语与 `@jx/ui-kit` 的组件，管理端与 DSH 的右侧都能用
- [ ] 渲染测试覆盖草案里的控件类型

## 进度日志

- 2026-12-02 claude：创建任务
