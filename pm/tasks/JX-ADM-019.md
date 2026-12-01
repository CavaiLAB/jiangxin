---
id: JX-ADM-019
title: 认证页的账号接口改用从 Kun 公开契约生成的类型
status: todo
stage: MX
area: ADM
wave: 6
priority: P2
type: infra
owner: ""
estimate: 2d
depends: [JX-QA-010]
refs:
  - contracts/README.md
  - docs/15-packages.md#4
  - docs/04-architecture.md#7
updated: 2026-12-02
---

## 背景

登录方式、验证码、注册与微信扫码这几个接口已进 Kun 的公开契约，类型从契约生成放在 `contracts/`，认证页手写的类型对着它核对（JX-QA-010）。账号密码登录、选择租户、改密等账号接口还没有进 Kun 的公开契约，认证页里它们的类型仍是照身份服务的说明手写的；进了以后用同步命令收进来（包与应用的去向第 2.4、4 节，contracts 的说明）。要等 Kun 先把这几个接口放进公开契约。

## 验收

- [ ] 账号接口的契约用同步命令收进 `contracts/`，生成类型
- [ ] 认证页的账号接口改用生成的类型，或让手写的类型对着它核对；对不上的地方照 contracts 的说明处理
- [ ] 包与应用的去向第 2.4、4 节的现状跟着改

## 进度日志

- 2026-12-02 claude：创建任务
