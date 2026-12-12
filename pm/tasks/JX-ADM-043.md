---
id: JX-ADM-043
title: 改密完成但自动登录失败时引导使用新密码
status: doing
stage: MX
area: ADM
wave: 6
priority: P1
type: fix
owner: "cody"
estimate: 1d
depends: []
refs: []
updated: 2026-12-12
---

## 背景

首次设置密码后若自动登录遇到错误，用户需要知道改密已完成并能立即回到登录页。

## 验收

- [ ] 管理端和认证页仅在明确收到改密完成的错误码后返回登录并提示使用新密码。
- [ ] 中英文提示、原有密码校验和服务异常场景通过验证。

## 进度日志

- 2026-12-12 cody：创建任务
- 2026-12-12 cody：开始
