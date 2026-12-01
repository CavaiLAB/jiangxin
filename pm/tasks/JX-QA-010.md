---
id: JX-QA-010
title: 接口契约的快照进 CI：收进 Kun 的契约原件，生成类型并核对
status: done
stage: MX
area: QA
wave: 10
priority: P2
type: test
owner: ""
estimate: 3d
depends: []
refs:
  - contracts/README.md
  - contracts/kun/source.json
  - docs/12-standards.md#4
  - docs/15-packages.md#2.4
updated: 2026-12-02
---

## 背景

能自动查的都进 CI 已定，接口契约的快照是其中一项（遵循的标准第 4 节）。匠心调 Kun 的接口时，类型从 Kun 发布的契约生成，不照说明手写：`contracts/`（包 `@jx/contracts`）按 Kun 的某个标签收进契约原件，从原件生成类型，手写的类型对着它在编译期核对。现在收了登录渠道这一份，只覆盖已进 Kun 公开契约的几个接口；账号接口见 JX-ADM-019。补登，方便以后追溯。

## 验收

- [x] 契约原件按 Kun 的标签与提交钉住，来源记在 `contracts/kun/source.json`
- [x] 有同步、生成与核对的脚本；原件与生成的类型对不上、手写的类型与契约对不上，`pnpm run check` 与 CI 的 `contracts` 工作流都会报出来
- [x] 遵循的标准第 4 节与包与应用的去向第 2.4 节的现状跟着改

## 进度日志

- 2026-12-02 claude：补登已完成的工作：随 PR #124 合入；完成
