---
id: JX-PKG-014
title: 右侧的页面作为 Agent 的上下文，Agent 在右侧打开对应的页面
status: todo
stage: M1
area: PKG
wave: 7
priority: P1
type: feature
owner: ""
estimate: 3d
depends: [JX-PKG-004, JX-PKG-009]
refs:
  - docs/13-roadmap.md#2.1
  - docs/03-product.md#3
updated: 2026-12-02
---

## 背景

M1 的完成标志里，Agent 查到数据以后在右侧打开对应的页面；右侧当前的页面和选中的记录是 Agent 的上下文（路线第 2.1 节；产品形态第 3 节，后一条是早先的提议，怎么落到 DSH 的客户端上延期）。

## 验收

- [ ] Agent 能在 DSH 的右侧打开平台的页面并定位到记录
- [ ] 右侧当前的页面与选中的记录能作为上下文交给 Agent
- [ ] 做法照导航与右侧的提议（JX-PKG-009）

## 进度日志

- 2026-12-02 claude：创建任务
