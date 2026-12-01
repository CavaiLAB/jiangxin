---
id: JX-DEP-003
title: 单机版的 Docker Compose 装配
status: todo
stage: MX
area: DEP
wave: 5
priority: P1
type: infra
owner: ""
estimate: 5d
depends: [JX-DEP-001, JX-DEP-002]
refs:
  - docs/04-architecture.md#5.3
  - docs/09-dsh-integration.md#9.1
  - README.md
updated: 2026-12-02
---

## 背景

单机版一台服务器，用 Docker Compose 跑 Kun 网关、平台及其基础服务；身份服务与平台服务同一个进程，网关独立；默认不装配置中心；模型入口是 Compose 里多一个容器；只有 Web 管理端加桌面工作区（总体架构第 5.3 节）。平台主页「还没有的」里列着两套各自的装配。在新的注册页接上以前，Kun 旧页面上的品牌要在部署配置里配成匠心的（DSH 与企业级平台的对接第 9.1 节）。

## 验收

- [ ] `deploy/` 里的单机版装配一条命令起来，管理端与认证页可用
- [ ] 首次部署时在网页上创建首位超级管理员
- [ ] 桌面端连这套部署能登录、用开放的模型
- [ ] Kun 旧页面的品牌配成匠心的名称与 logo；新的注册页（JX-ADM-004）接上以后去掉

## 进度日志

- 2026-12-02 claude：创建任务
