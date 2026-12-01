---
id: JX-ADM-004
title: 申请开通与查看申请进度两个注册页
status: todo
stage: MX
area: ADM
wave: 6
priority: P1
type: feature
owner: ""
estimate: 3d
depends: []
refs:
  - docs/15-packages.md#2.3
  - docs/09-dsh-integration.md#4.1
  - README.md
updated: 2026-12-02
---

## 背景

租户自助开通的申请人公开页（申请开通、查看申请进度）到匠心重新设计已定，还没有做；现在登录页上的「申请开通」仍链到 Kun 的旧页面（包与应用的去向第 2.3 节）。Kun 里的旧注册页等这两页接上以后再移。

## 验收

- [ ] 认证页里有申请开通与查看申请进度两页，接 Kun 的开通申请接口
- [ ] 登录页上的「申请开通」改链到新页面；身份服务没装开通申请的组件时不显示那一行
- [ ] 包与应用的去向第 2.3 节与 DSH 与企业级平台的对接第 4.1 节的现状跟着改

## 进度日志

- 2026-12-02 claude：创建任务
