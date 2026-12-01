---
id: JX-WEB-005
title: 入口页：登录以后普通用户进工作区，管理员进管理端
status: todo
stage: MX
area: WEB
wave: 7
priority: P1
type: feature
owner: ""
estimate: 2d
depends: []
refs:
  - docs/03-product.md#2
  - docs/09-dsh-integration.md#4.2
  - docs/09-dsh-integration.md#4.4
updated: 2026-12-02
---

## 背景

登录以后，普通用户直接进工作区，管理员进管理端，入口页兜底，已定，没有实现（DSH 与企业级平台的对接第 4.2、4.4 节）。入口页放在哪个应用里，文档里还没有写；单机版没有托管的 Web 工作区。

## 验收

- [ ] 入口页放在哪定下来（纯技术的选择交给整理者），写进包与应用的去向
- [ ] 普通用户登录以后到工作区，管理员到管理端，两样都不是时到入口页；单机版里普通用户去哪写清
- [ ] DSH 与企业级平台的对接第 4.4 节的现状跟着改

## 进度日志

- 2026-12-02 claude：创建任务
