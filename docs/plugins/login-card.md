# 登录卡片

## 功能介绍

`jx.auth-login-card` 是认证宿主内的 Cordis 插件。桌面欢迎页和 Web 应用从各自的授权请求打开同一张卡片。卡片画出品牌、背景和「其他登录方式」，具体表单由各渠道插件提供。

## 如何使用

1. 在桌面欢迎页点「登录」，系统浏览器会打开身份服务上的卡片。使用 Web 应用时，从应用自己的登录入口进入。
2. 网页端在微信可用时先显示扫码。桌面端优先显示上次成功使用且仍可用的方式，首次按客户端配置的顺序显示。点「其他登录方式」下的图标可就地切换。
3. 预期看到微信却只出现密码时，请平台超管在「服务管理 → 登录方式」查看**客户端**这一列和微信的可用状态。[微信扫码配置](auth-wechat.md) · [管理登录方式](integrations.md)

## 代码位置

- Cordis 注册与渠道装配见 [apps/console/auth/src/host.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/apps/console/auth/src/host.tsx)。
- 卡片、渠道切换与首屏选择见 [apps/console/auth/src/components/login-card.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/apps/console/auth/src/components/login-card.tsx)。
- 背景与布局见 [apps/console/auth/src/components/auth-layout.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/apps/console/auth/src/components/auth-layout.tsx)。
