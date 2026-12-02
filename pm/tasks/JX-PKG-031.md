---
id: JX-PKG-031
title: 工具的测试进 CI：假授权服务器、假连接器、假模型与插件导入器的测试现在只在本机跑
status: todo
stage: MX
area: PKG
wave: 7
priority: P2
type: test
owner: ""
estimate: 0.5d
depends: []
refs:
  - tools/mock-oauth/README.md
  - tools/plugin-import/README.md
updated: 2026-12-03
---

## 背景

`tools/` 下几个工具各带一组 `node --test` 的测试：假授权服务器 `tools/mock-oauth/`、假连接器 `tools/mock-connector/`、假模型 `tools/mock-model/`、插件导入器 `tools/plugin-import/`。这些测试现在只在本机跑，CI 的工作流里没有它们（已有）。改这几个工具的 PR 靠提交的人自己跑，漏跑时没有东西拦。

插件样板的端到端检查 `examples/plugins/run-local.sh` 要起 Agent 运行时，不在这个任务里。

## 验收

- [ ] CI 里有一个作业跑这四组测试，改到 `tools/mock-oauth/`、`tools/mock-connector/`、`tools/mock-model/`、`tools/plugin-import/` 时触发
- [ ] 作业里测试要的依赖写清楚从哪来（只用 Node 自带模块的不装依赖；要用发行目录里的包的，照现有工作流的装法）
- [ ] 测试监听的端口都用系统分配的，不和别的作业抢
- [ ] 各工具的说明里写明测试在 CI 里跑

## 进度日志

- 2026-12-03 claude：创建任务
