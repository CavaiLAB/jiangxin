---
id: JX-WEB-010
title: Web 端在集群上的验证
status: todo
stage: MX
area: WEB
wave: 7
priority: P2
type: test
owner: ""
estimate: 3d
depends: [JX-SBX-003]
refs:
  - docs/09-dsh-integration.md#4.2
  - docs/13-roadmap.md#2.2
updated: 2026-12-02
---

## 背景

Web 端先不在集群上做验证，等托管实例的底座选定以后再做（DSH 与企业级平台的对接第 4.2 节第 8 条）。底座已定是 CubeSandbox，还没有在它的 v0.8.0 上把托管实例试通。

## 验收

- [ ] 在集群上起工作区服务与托管实例，走完登录、进自己的实例、对话
- [ ] 结果写进 DSH 与企业级平台的对接第 4.2 节

## 进度日志

- 2026-12-02 claude：创建任务
