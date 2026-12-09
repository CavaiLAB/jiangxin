---
id: JX-ADM-028
title: 管理端同源内聚双栏首次初始化与登录界面，不跨端口跳转身份服务
status: doing
stage: MX
area: ADM
wave: 6
priority: P0
type: feature
owner: "antigravity"
estimate: 1d
depends: []
refs:
  - docs/16-design.md#3.1
updated: 2026-12-07
---

## 背景

管理端由网关同源托管（`/admin/`），此前未登录或退出时会顶层跳转至身份服务源（如 `127.0.0.1:54562`）完成首次超级管理员初始化或登录，导致管理端与桌面客户端的登录入口混淆，首次初始化完成后还停留在「请从管理端入口登录」而无法直接原地登录；同时 Aspire Dashboard 在 `platform` 上额外暴露了不带授权参数的裸 `/login/`「认证页」链接，点击即报「登录入口无效」，且 `pnpm dev` 默认自动引导 `ops` 超管跳过了页面右侧的手动初始化流程。

## 验收

- [x] 管理端 `/admin/` 未登录或退出登录、切换工作空间时全程留在网关同源地址，不再跨端口跳转身份服务；左侧展示品牌展台（`AuthLayout`），右侧按平台初始化状态渲染。
- [x] 平台尚未创建超级管理员时，管理端右侧渲染「创建超级管理员」表单；提交成功后立即在右侧原地切换为「欢迎登录匠心」分栏登录表单并展示提示，无需离开页面。
- [x] 平台已初始化时，管理端右侧渲染分栏欢迎登录表单（`账号登录` / `手机号登录` 分段标签、单点登录入口、`其他登录方式` 微信与邮箱按钮、工作空间选择与首登改密），经网关 `/auth/identity/*` 完成同源认证与 `qian.sid` 会话建立后原地进入 `ConsoleShell`。
- [x] 桌面客户端 OIDC PKCE 授权请求继续在身份服务 `/login` 渲染居中紧凑登录卡片，互不干扰。
- [x] Aspire 开发环境移除 `platform` 上误导性的裸 `/login/`「认证页」链接，`pnpm dev` 默认保持新库未初始化以支持在管理端右侧手动创建超级管理员（`JX_DEVENV_AUTO_SEED=1` 与 `dev-env.sh up` 保留自动预置种子能力）。

## 进度日志

- 2026-12-07 antigravity：创建任务
- 2026-12-07 antigravity：完成 `ConsoleAuthGate` 同源初始化与欢迎登录页、Aspire 开发环境调整，并通过 `@jx/console` 单测、构建与前端覆盖率门禁
