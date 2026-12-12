# 登录界面插件

## 功能介绍

`@jx/auth-login` 是统一的登录界面 Cordis 插件，同时供认证页（`/login`）与匠心工业平台管理端（`/admin`）共用。插件按 `jx.auth.channels` 中当前已挂载且身份服务已开放的登录渠道自动渲染 OIDC 授权卡片、客户端紧凑弹窗卡片与管理端分栏登录界面，并统一衔接多工作空间选择与首次强制改密流程。

## 如何使用

打开管理端或从客户端发起登录即可进入由该插件渲染的登录视图。根据企业已装配并开启的渠道插件切换账号密码、手机短信、邮箱、微信扫码或企业单点登录，登录成功后自动回到发起方或进入已授权的工作空间。

## 代码位置

- 插件注册入口见 [platform/plugins/auth-login/src/index.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/platform/plugins/auth-login/src/index.tsx)。
- 授权登录卡片与紧凑卡片视图见 [platform/plugins/auth-login/src/CardLoginView.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/platform/plugins/auth-login/src/CardLoginView.tsx)。
- 管理端分栏登录视图见 [platform/plugins/auth-login/src/ConsoleLoginView.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/platform/plugins/auth-login/src/ConsoleLoginView.tsx)。
