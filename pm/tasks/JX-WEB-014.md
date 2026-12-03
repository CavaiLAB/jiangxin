---
id: JX-WEB-014
title: 固定 Aspire 本机桌面登录入口并接入身份服务
status: doing
stage: MX
area: WEB
wave: 7
priority: P1
type: fix
owner: "cody"
estimate: 0.5d
depends: []
refs:
  - tools/dev-env/README.md
updated: 2026-12-04
---

## 背景

本机桌面登录使用产品确认的 54562 地址和微信扫码卡片，并保留身份服务的真实授权与客户端回调。

## 验收

- [ ] Aspire 在 54562 发布身份服务和客户端授权地址，沿用现有状态目录时同样生效。
- [ ] 端口冲突和旧实例可识别，桌面登录继续使用真实授权和回调。

## 进度日志

- 2026-12-04 cody：创建任务
- 2026-12-04 cody：检查已有端口记录、冲突处理和当前登录渠道配置。
