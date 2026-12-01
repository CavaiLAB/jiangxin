---
id: JX-WEB-006
title: 工作区服务按需创建与回收托管实例：空闲 30 分钟暂停，上限做成配置
status: todo
stage: MX
area: WEB
wave: 7
priority: P1
type: feature
owner: ""
estimate: 5d
depends: [JX-SBX-004]
refs:
  - docs/09-dsh-integration.md#3
  - docs/03-product.md#1
  - services/workspace/README.md
  - README.md
updated: 2026-12-02
---

## 背景

托管实例每个正在用的人一个，按需启动、空闲回收、有上限；空闲 30 分钟暂停，上限做成配置（DSH 与企业级平台的对接第 3 节）。现在的过渡实现是部署时按名单预先分配的普通容器，工作区服务不启动实例。平台主页「还没有的」里列着按需创建和空闲回收。

## 验收

- [ ] 登录的成员没有实例时，由工作区服务在 CubeSandbox 里创建；空闲 30 分钟暂停，再来时恢复
- [ ] 同时在跑的实例有上限，上限是配置；到了上限给出明确的提示
- [ ] 不再需要按名单预先分配；工作区服务的说明与 DSH 与企业级平台的对接第 3、4.2 节的现状跟着改

## 进度日志

- 2026-12-02 claude：创建任务
