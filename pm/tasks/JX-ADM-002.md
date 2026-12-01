---
id: JX-ADM-002
title: 管理端：登录、模型服务管理与集成中心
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
  - apps/console/README.md
  - docs/03-product.md#4
  - docs/13-roadmap.md#2.2
updated: 2026-12-02
---

## 背景

管理端提前做，先做登录和模型服务已定（路线第 2.2 节线 6）。管理端是独立的 Cordis 宿主，模型服务与集成中心是只有浏览器一半的页面插件，经 `jx.pages` 登记。补登，方便以后追溯。

## 验收

- [x] 管理员经 Kun 的网关登录、切换工作空间；「退出登录」连身份服务的会话一起退
- [x] 登记上游、同步模型、设开放范围与上下线
- [x] 集成中心配短信与邮件的供应商、模板与投递场景
- [x] 每个人可以换主题色，缺省是蓝色

## 进度日志

- 2026-12-02 claude：补登已完成的工作：随 PR #88、#96、#98、#102、#111、#116 合入；完成
