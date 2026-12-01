---
id: JX-ADM-005
title: 成员管理页
status: todo
stage: MX
area: ADM
wave: 6
priority: P1
type: feature
owner: ""
estimate: 5d
depends: []
refs:
  - docs/03-product.md#4
  - docs/13-roadmap.md#2.2
  - docs/15-packages.md#2.3
  - README.md
updated: 2026-12-02
---

## 背景

成员管理页放管理端，Kun 只出接口；Kun 里现有的租户与成员页在管理端里重做（产品形态第 4 节）。平台主页「还没有的」里列着管理端里的成员与角色管理。

## 验收

- [ ] 管理端里有成员页，列出并管理工作空间里的成员，接 Kun 的接口
- [ ] 对人叫「工作空间」，没有权限的人看不到入口
- [ ] 页面插件经 `jx.pages` 登记，单测覆盖主要的状态

## 进度日志

- 2026-12-02 claude：创建任务
