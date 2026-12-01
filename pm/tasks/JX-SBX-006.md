---
id: JX-SBX-006
title: 托管实例的网络出站策略：只放行模型服务的地址
status: todo
stage: MX
area: SBX
wave: 7
priority: P2
type: infra
owner: ""
estimate: 2d
depends: [JX-SBX-004]
refs:
  - docs/09-dsh-integration.md#5.2
updated: 2026-12-02
---

## 背景

配置管不住全部外联；每个托管实例要有网络层的出站策略，只放行模型服务的地址，部署时做，还没有实现（DSH 与企业级平台的对接第 5.2 节）。

## 验收

- [ ] CubeSandbox 上的托管实例只能连模型服务的地址，别的外联被拦下
- [ ] 照外联检查的做法核对一遍，结果写进 DSH 与企业级平台的对接第 5.2 节

## 进度日志

- 2026-12-02 claude：创建任务
