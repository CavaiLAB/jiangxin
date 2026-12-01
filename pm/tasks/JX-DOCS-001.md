---
id: JX-DOCS-001
title: 文档站：Rspress 搭在 website/，CI 构建检查并发布
status: done
stage: MX
area: DOCS
wave: 1
priority: P1
type: infra
owner: ""
estimate: 3d
depends: []
refs:
  - website/README.md
  - docs/14-governance.md#5
  - .github/workflows/docs-site.yml
updated: 2026-12-02
---

## 背景

文档站用 Rspress，搭在 `website/` 下，已定；只放本仓库的文档，每个 PR 都构建，死链与失效的锚点让构建失败，合入以后发布。补登，方便以后追溯。

## 验收

- [x] `pnpm build` 构建站点，检查死链与锚点，Mermaid 渲染成静态图
- [x] `docs-site` 工作流在 PR 上构建，主干上站点的输入变了以后发布

## 进度日志

- 2026-12-02 claude：补登已完成的工作：随 PR #1、#2、#3 搭起，之后随 PR #119 改成按站点自身的构建输入发布；完成
