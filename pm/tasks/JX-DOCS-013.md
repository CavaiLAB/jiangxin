---
id: JX-DOCS-013
title: 记忆一篇：压缩的参数落地以后，把提议改成已有
status: review
stage: MX
area: DOCS
wave: 7
priority: P2
type: doc
owner: "claude"
estimate: 0.5d
depends: []
refs:
  - docs/19-memory.md
updated: 2026-12-03
---

## 背景

发行目录和托管实例的会话预设已经配上压缩的三个参数。《记忆》第 4.1 节、第 4.2 节、第 13 节、第 14 节里说到这三个数的地方还标着提议和规划，改成已有；补上三个数都改时 20 万与切换模型两组试出来的结果。只改文档。

## 验收

- [x] `docs/19-memory.md` 里说压缩参数的地方，和主干上的实现对得上：已经做了的标「已有」，没有做的仍标提议或规划
- [x] 在 `website/` 下 `pnpm build` 通过

## 进度日志

- 2026-12-03 claude：创建任务
- 2026-12-03 claude：文档已改，站点构建通过后开 PR
