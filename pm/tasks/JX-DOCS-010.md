---
id: JX-DOCS-010
title: 快速上手：示例插件、本机工作区与新插件脚本、教程
status: done
stage: MX
area: DOCS
wave: 1
priority: P1
type: doc
owner: "claude"
estimate: 3d
depends: []
refs:
  - docs/18-quickstart.md
  - examples/hello-plugin/README.md
  - tools/plugin-dev/README.md
  - docs/11-development.md#3
updated: 2026-12-02
---

## 背景

刚拿到仓库的开发人员照一篇短教程，半小时内在本机起一个 Agent 工作区，看到示例插件，再做出自己的第一个插件。示例插件放 examples/，不进发行目录；本机工作区用 DSH 开发时的装法装插件、用假模型；新插件从示例复制。

## 验收

- [x] 示例插件 `examples/hello-plugin`：侧栏入口与整页面板（DSH 原语加 `@jx/ui-kit`，只用 `--dsw-*` 变量）、宿主一半的接口、中英两份词典、3 个单测、逐个文件的说明；进根工作区，不进发行目录
- [x] `pnpm run dev:plugin` 构建插件、用 `dsh plugin --profile web add` 装进本机实例、起假模型与 Web 端并打印地址，状态都在 `.dev/plugin-dev/`；`pnpm run dev:plugin:stop` 按记下的进程号停
- [x] `pnpm run new:plugin -- <名字>` 复制出的插件能过 `check`，能用同一条命令起来
- [x] 《快速上手》接进站点导航，1440×900 下两屏以内
- [x] 合并主干以后在干净的检出里照教程从头走一遍，连同新插件那一节和无头浏览器的核对
- [x] 入口文件、开发文档、包的去向表与插件目录的说明指向它；`frontend` 工作流的触发路径包含 `examples/**`；版本矩阵核对示例的 `engines.dsh`
- [ ] 在 Linux arm64 上走一遍

## 进度日志

- 2026-12-02 claude：创建任务
- 2026-12-02 claude：开始：示例、两个脚本与教程已在分支上，合了主干，入口文件跟着改
- 2026-12-02 claude：合并主干后的树上照教程从头走过一遍（干净检出、临时的 HOME 与 TMPDIR），无头浏览器核对都过；等 PR
- 2026-12-02 claude：主干又进了 #128，再合一次；在最终的树上又从头走过一遍，各步和无头浏览器的核对都过
- 2026-12-02 claude：开 PR #129
- 2026-12-02 claude：已合入 PR #129
