---
id: JX-ADM-026
title: Web 登录卡片默认微信扫码与渠道切换
status: review
stage: MX
area: ADM
wave: 7
priority: P1
type: feature
owner: "cody"
estimate: 1d
depends: [JX-ADM-025]
refs:
  - docs/16-design.md
updated: 2026-12-03
---

## 背景

Web 登录按设计样张居中显示微信扫码，可在同一卡片切换管理员开放的其他渠道，复用 Cordis 宿主。

## 验收

- [ ] 微信开放时首屏取真实小程序码，其他开放渠道按目录顺序在同一卡片切换。
- [ ] 普通网页使用居中品牌卡片与工程网格背景，保留注册、开通申请、语言切换和单渠道回退。
- [ ] 验证 Cordis 装配、扫码生命周期、深浅色、窄屏及桌面卡片回归。

## 进度日志

- 2026-12-03 cody：创建任务
- 2026-12-03 cody：核对样张与真实浏览器登录入口
- 2026-12-03 cody：已完成 Web 卡片及渠道切换，提交浏览器与无障碍回归验收
