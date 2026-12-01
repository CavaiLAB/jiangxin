---
id: JX-ADM-001
title: 认证页：匠心的登录页接 Kun 身份服务，由身份服务同源托管
status: done
stage: MX
area: ADM
wave: 6
priority: P1
type: feature
owner: ""
estimate: 8d
depends: []
refs:
  - apps/console/auth/README.md
  - docs/15-packages.md#4
  - docs/13-roadmap.md#2.4
  - docs/09-dsh-integration.md#4.1
updated: 2026-12-02
---

## 背景

登录、工作区和管理端等产品页面放到匠心重新设计，先用登录页跑通前后端流程（路线第 2.4 节）。认证页在 `apps/console/auth/`，装四个认证渠道插件，由 Kun 的身份服务在 `/login/` 同源托管，已在单机版接上。补登，方便以后追溯。

## 验收

- [x] 登录、选择工作空间、切换、强制改密、单点登录对着 Kun 的本机联调环境走通
- [x] 注册、短信与邮箱验证码、微信扫码登录与确认小程序、首次设置超级管理员、确认登录页都有了
- [x] 单测、CSP 校验与浏览器渠道回归通过，自动的无障碍检查没有严重问题

## 进度日志

- 2026-12-02 claude：补登已完成的工作：随 PR #87、#94、#97、#101、#104、#107 合入；完成。还没有的：找回密码（JX-ADM-003），申请开通与查看进度两页（JX-ADM-004）
