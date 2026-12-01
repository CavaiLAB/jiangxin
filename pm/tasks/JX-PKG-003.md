---
id: JX-PKG-003
title: DSH 宿主插件：品牌包与企业插件样板
status: done
stage: MX
area: PKG
wave: 7
priority: P1
type: feature
owner: ""
estimate: 3d
depends: []
refs:
  - plugins/brand-theme/README.md
  - plugins/enterprise-workbench/README.md
  - docs/09-dsh-integration.md#9
updated: 2026-12-02
---

## 背景

品牌包把 DSH 界面上的名称、标志、主题色和文案换成匠心的，挂在命令行那一层，用的人关不掉；企业插件样板演示自己的后端接口加一个整页面板，数据是假的。两个都以打包件装进发行目录。补登，方便以后追溯。

## 验收

- [x] 品牌包装在发行目录里，启动前检查核对它没有被停用
- [x] 样板插件在 DSH 与独立宿主里都能装，设备台账有带搜索的多选筛选

## 进度日志

- 2026-12-02 claude：补登已完成的工作：随 PR #59 合入，缺省主色改成蓝色随 PR #116，台账的多选筛选随 PR #108；完成
