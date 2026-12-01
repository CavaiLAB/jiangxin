---
id: JX-ADM-015
title: 微信扫码登录的开关与小程序参数放进管理端
status: todo
stage: MX
area: ADM
wave: 6
priority: P2
type: feature
owner: ""
estimate: 2d
depends: []
refs:
  - docs/09-dsh-integration.md#4.1
updated: 2026-12-02
---

## 背景

微信扫码登录选配、缺省不开，开关和小程序的参数在管理后台里配，已定；现在在身份服务的部署配置里，管理后台里还没有（DSH 与企业级平台的对接第 4.1 节）。

## 验收

- [ ] 管理端里能开关微信扫码登录、填小程序的参数，接 Kun 的接口
- [ ] 凭据类的参数只存引用，照总体架构第 6 节的「凭据只存引用」
- [ ] DSH 与企业级平台的对接第 4.1 节的现状跟着改

## 进度日志

- 2026-12-02 claude：创建任务
