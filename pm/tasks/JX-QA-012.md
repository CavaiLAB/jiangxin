---
id: JX-QA-012
title: 许可声明补齐：企业插件样板的 NOTICE.md，桌面端安装包带上匠心的 LICENSE
status: todo
stage: MX
area: QA
wave: 10
priority: P2
type: fix
owner: ""
estimate: 1d
depends: []
refs:
  - docs/12-standards.md#3.5
  - docs/14-governance.md#8
  - plugins/enterprise-workbench/README.md
  - apps/desktop/README.md
updated: 2026-12-02
---

## 背景

遵循的标准第 3.5 节：插件样板的构建产物里打进了界面包用到的第三方代码，样板却没有自己的 `NOTICE.md`；桌面端的安装包里带了 DSH、Electron、Chromium 的许可，没有带匠心自己的 `LICENSE`。第三方组件保留各自的许可和版权声明已定（协作约定第 8 节）。

## 验收

- [ ] `plugins/enterprise-workbench/` 有 `NOTICE.md`，列出打进构建产物的第三方代码与许可；发行目录里的打包件跟着更新
- [ ] 桌面端的安装包里带上仓库根目录的 `LICENSE`
- [ ] 遵循的标准第 3.5 节的现状跟着改

## 进度日志

- 2026-12-02 claude：创建任务
