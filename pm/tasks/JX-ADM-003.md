---
id: JX-ADM-003
title: 找回密码
status: todo
stage: MX
area: ADM
wave: 6
priority: P0
type: feature
owner: ""
estimate: 3d
depends: []
refs:
  - docs/13-roadmap.md#2.4
  - docs/15-packages.md#4
  - apps/console/auth/README.md
  - README.md
updated: 2026-12-02
---

## 背景

认证页先做找回密码与验证码登录，其余随后；验证码登录做了，找回密码还没有（路线第 2.4 节，包与应用的去向第 4 节）。平台主页「还没有的」里排在第一。

## 验收

- [ ] 认证页有找回密码的流程，接 Kun 身份服务的接口，不透露账号存不存在
- [ ] 状态与错误照设计规范第 5.1 节的做法，中英文两套文案
- [ ] 单测与浏览器渠道回归覆盖新流程；认证页的说明与各篇的现状跟着改

## 进度日志

- 2026-12-02 claude：创建任务
