---
id: JX-DIST-006
title: 版本矩阵：匠心配的 Kun、DSH 与工具链的版本，连同核对脚本
status: done
stage: MX
area: DIST
wave: 7
priority: P2
type: infra
owner: ""
estimate: 2d
depends: []
refs:
  - docs/17-versions.md
  - versions.json
  - tools/check-versions.mjs
  - docs/14-governance.md#7
updated: 2026-12-02
---

## 背景

协作约定第 7 节定了由 `jiangxin` 维护一张版本矩阵：哪个版本的匠心配哪个版本的 Kun 与 DSH。匠心还没有发布过，矩阵里只有主干这一行。补登，方便以后追溯。

## 验收

- [x] 版本矩阵入库：一篇文档加仓库根的 `versions.json`，列出主干现在钉的 Kun、DSH 与 Node、pnpm、Electron、.NET 的版本，每一项写明真正的来源和跟着写的地方
- [x] 核对脚本只读不改，接进根上的 `pnpm run check` 与 CI 的 `contracts` 工作流
- [x] 写明升级其中一项时要动哪里；协作约定第 7 节指向它

## 进度日志

- 2026-12-02 claude：补登已完成的工作：随 PR #124 合入；完成
