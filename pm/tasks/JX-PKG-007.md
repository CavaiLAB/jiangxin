---
id: JX-PKG-007
title: 界面包做成一个插件、各插件共用一份
status: todo
stage: MX
area: PKG
wave: 9
priority: P1
type: feature
owner: ""
estimate: 3d
depends: []
refs:
  - docs/13-roadmap.md#2.2
  - docs/15-packages.md#2.2
  - packages/ui-kit/README.md
updated: 2026-12-02
---

## 背景

路线第 2.2 节线 9：界面包做成一个插件、各插件共用一份，已定。现在用到它的插件构建时各自打进一份（遵循的标准第 3.5 节提到样板的构建产物里打进了界面包用到的第三方代码）。

## 验收

- [ ] `@jx/ui-kit` 作为一个 DSH 插件装进发行目录，别的插件引用它，不再各自打包
- [ ] 独立宿主里的管理端与认证页照旧能用
- [ ] 发行目录的打包脚本与包与应用的去向第 2.2 节跟着改

## 进度日志

- 2026-12-02 claude：创建任务
