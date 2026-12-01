---
id: JX-PKG-002
title: 平台契约与独立 Cordis 宿主（@jx/platform）
status: done
stage: MX
area: PKG
wave: 6
priority: P1
type: feature
owner: ""
estimate: 3d
depends: []
refs:
  - packages/platform/README.md
  - docs/15-packages.md#2.2
  - docs/11-development.md#4
updated: 2026-12-02
---

## 背景

管理端与认证页跑在独立的浏览器 Cordis 宿主里，页面经 `jx.pages` 登记，认证渠道经 `jx.auth.channels` 登记；`@jx/platform` 提供这些契约和宿主，复用 DSH 的主题与原语。补登，方便以后追溯。

## 验收

- [x] 契约 `jx.api`、`jx.session`、`jx.pages`、`jx.auth.channels` 与独立宿主可用
- [x] 企业插件样板能原样挂进独立宿主，有验收测试

## 进度日志

- 2026-12-02 claude：补登已完成的工作：随 PR #102 合入；完成
