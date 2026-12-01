---
id: JX-DOCS-005
title: 给大模型的入口：文档站生成 llms.txt 与 llms-full.txt
status: todo
stage: MX
area: DOCS
wave: 1
priority: P0
type: feature
owner: ""
estimate: 1d
depends: []
refs:
  - docs/11-development.md#10.2
  - website/README.md
updated: 2026-12-02
---

## 背景

先做哪几样已定，第一样是给匠心的文档站开给大模型的入口，现在还没有做（在平台上做开发第 10.2 节）。建议用 Rspress 自带的给大模型的输出，开头写明从哪里读起，并指向 Kun 的那一份，这是提议。

## 验收

- [ ] 站点构建时生成 `llms.txt` 与 `llms-full.txt`，随站点发布
- [ ] 开头写明从哪里读起，并指向 Kun 的那一份
- [ ] 在平台上做开发第 10.1、10.2 节的现状跟着改

## 进度日志

- 2026-12-02 claude：创建任务
