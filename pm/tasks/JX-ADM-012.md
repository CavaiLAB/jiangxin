---
id: JX-ADM-012
title: 模型服务页的参考目录：缺省用随包的那份，点「刷新」才联网
status: todo
stage: MX
area: ADM
wave: 6
priority: P2
type: fix
owner: ""
estimate: 1d
depends: []
refs:
  - docs/04-architecture.md#2.2
  - apps/console/README.md
updated: 2026-12-02
---

## 背景

管理端取 Models.dev 的公开目录作参考已定：缺省不联网，用随包带的那一份，管理员点「刷新」才联网；现在的实现读目录时每 6 小时自动联网刷新一次，没有开关，还没有照这一条改（总体架构第 2.2 节）。取目录在 Kun 一侧，这里做管理端的那一半。

## 验收

- [ ] 模型服务页显示参考目录用的是哪一份、什么时候的
- [ ] 有「刷新」，点了才联网；不点不联网
- [ ] 总体架构第 2.2 节的现状跟着改

## 进度日志

- 2026-12-02 claude：创建任务
