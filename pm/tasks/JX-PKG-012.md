---
id: JX-PKG-012
title: 给 Agent 的生成工具：查控件、查数据
status: todo
stage: M3
area: PKG
wave: 8
priority: P1
type: feature
owner: ""
estimate: 3d
depends: []
refs:
  - docs/13-roadmap.md#2.1
  - docs/05-plugin-model.md#7.1
updated: 2026-12-02
---

## 背景

第二条线里给 Agent 用的生成工具有五样：查控件、查数据、校验、预览、试发布（路线第 2.1 节）。这一项做前两样：Agent 生成应用之前，查得到有哪些控件能用、租户里有哪些数据。

## 验收

- [ ] DSH 里的 Agent 有查控件的工具，返回渲染器支持的控件与用法
- [ ] 有查数据的工具，只返回这个人有权限看到的数据描述
- [ ] 工具调平台时由平台判权限，不在实例里判

## 进度日志

- 2026-12-02 claude：创建任务
