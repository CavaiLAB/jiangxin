---
id: JX-DEP-004
title: 企业版的 K3s 装配
status: todo
stage: MX
area: DEP
wave: 5
priority: P2
type: infra
owner: ""
estimate: 8d
depends: [JX-DEP-001, JX-DEP-002, JX-SBX-004]
refs:
  - docs/04-architecture.md#5
  - docs/09-dsh-integration.md#4.1
updated: 2026-12-02
---

## 背景

企业版跑在 K3s 集群上，多租户、带推理；托管的 Web 工作区实例跑在 CubeSandbox 里；首位超级管理员用一次性的引导任务建，部署时不带网页安装的开关（总体架构第 5 节，DSH 与企业级平台的对接第 4.1 节）。

## 验收

- [ ] `deploy/` 里的企业版装配能在 K3s 上起来，工作区服务与托管实例可用
- [ ] 首位超级管理员经一次性的引导任务建，部署里没有网页安装的开关
- [ ] 总体架构第 5 节与 DSH 与企业级平台的对接第 4.1 节的现状跟着改

## 进度日志

- 2026-12-02 claude：创建任务
