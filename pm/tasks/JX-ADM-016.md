---
id: JX-ADM-016
title: 管理端的密钥填写与轮换：接平台自带的密钥库
status: todo
stage: MX
area: ADM
wave: 6
priority: P2
type: feature
owner: ""
estimate: 3d
depends: []
refs:
  - docs/04-architecture.md#6
  - docs/03-product.md#4
  - README.md
updated: 2026-12-02
---

## 背景

凭据只存引用：平台自带一个密钥库为主，业务表只存 `secretRef://` 引用，管理端能填、能轮换，取用留访问审计（总体架构第 6 节）。现在集成中心把凭据加密以后直接存在业务库里，是待改的现状；密钥库在 Kun 一侧还没有。平台主页「还没有的」里列着平台自带的密钥库。

## 验收

- [ ] 模型上游与集成中心的凭据在管理端里填进密钥库，业务表只存引用
- [ ] 管理端能轮换凭据，页面上不回显明文
- [ ] 产品形态第 4 节与总体架构第 6 节的现状跟着改

## 进度日志

- 2026-12-02 claude：创建任务
