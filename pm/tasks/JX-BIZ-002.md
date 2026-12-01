---
id: JX-BIZ-002
title: 第一个工业参考应用：生产日报的填报
status: todo
stage: M3
area: BIZ
wave: 11
priority: P2
type: feature
owner: ""
estimate: 5d
depends: [JX-PKG-010, JX-PKG-011]
refs:
  - docs/02-industrial-forms.md#2
  - docs/13-roadmap.md#2.1
  - docs/16-design.md#2.1
updated: 2026-12-02
---

## 背景

第一个工业参考应用做生产日报的填报，再接到排产，已定；M3 的例子里日报先按填报的来排：每人每天填一张单子，主管能看、能汇总（工业智能制造第 2 节，路线第 2.1 节）。填报界面的规范暂时不做（延期，设计规范第 2.1 节），日报的界面由渲染器画。

## 验收

- [ ] 用自然语言生成日报：每人每天填一张，主管能看、能汇总，权限走 Kun
- [ ] 发布到本租户，管理端的菜单里出现
- [ ] 接到排产的做法另拆任务

## 进度日志

- 2026-12-02 claude：创建任务
