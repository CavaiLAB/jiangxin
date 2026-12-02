---
id: JX-QA-011
title: 安全问题的报告入口
status: done
stage: MX
area: QA
wave: 10
priority: P2
type: doc
owner: "claude"
estimate: 0.5d
depends: []
refs:
  - docs/12-standards.md#4
  - docs/12-standards.md#3.4
updated: 2026-12-02
---

## 背景

遵循的标准第 3.4、4 节：两个仓库都没有写明安全问题怎么报告。

## 验收

- [x] 仓库里写明怎么私下报告安全问题，GitHub 上找得到入口；报告的渠道由产品负责人提供
- [x] 遵循的标准第 3.4、4 节的现状跟着改

## 进度日志

- 2026-12-02 claude：创建任务
- 2026-12-02 claude：开始：仓库的私下报告漏洞已经开了，写 SECURITY.md，标准一篇跟上
- 2026-12-02 claude：完成，转复核：仓库根加了 SECURITY.md，经 GitHub 的私下报告漏洞提交，Kun 的问题指到 Kun 的仓库；README 的「参与」指到它；遵循的标准第 3.4、4 节跟上，讲密钥扫描的地方写明仓库开了 GitHub 的密钥扫描与推送保护；Kun 还没有写明怎么报告，标准一篇照此写
- 2026-12-02 claude：开 PR #134
- 2026-12-02 claude：PR #134 已合入；Kun 的仓库也加了 SECURITY.md，标准一篇第 3.4、4 节照此改
