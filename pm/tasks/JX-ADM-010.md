---
id: JX-ADM-010
title: 生成应用的发布：审批与记录，发布以后出现在管理端的菜单里
status: todo
stage: M3
area: ADM
wave: 8
priority: P1
type: feature
owner: ""
estimate: 3d
depends: [JX-PKG-010, JX-PKG-011]
refs:
  - docs/13-roadmap.md#2.1
  - docs/05-plugin-model.md#7.1
updated: 2026-12-02
---

## 背景

生成应用的最小一圈：说一句话，右侧生成一个填报的日报，有表单、列表、权限；预览，发布到本租户，管理端的菜单里出现（路线第 2.1 节第二条线）。运行时安装数据描述的包在 Kun 一侧；这里做管理端里发布的审批、记录与菜单。

## 验收

- [ ] 发布到本租户要租户管理员批准，管理端里能批、能看记录
- [ ] 发布以后管理端的菜单里出现这个应用，页面由渲染器画
- [ ] 发布以后可以回滚，记录里写明是谁批准的

## 进度日志

- 2026-12-02 claude：创建任务
