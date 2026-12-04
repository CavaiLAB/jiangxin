# 登录卡片

## 功能介绍

`jx.auth-login-card` 是认证宿主内的 Cordis 插件。桌面欢迎页和 Web 应用从各自的授权请求打开同一张卡片。卡片画出品牌、背景和「其他登录方式」，具体表单由各渠道插件提供。

## 如何使用

1. 在桌面欢迎页点「登录」，系统浏览器会打开身份服务上的卡片。使用 Web 应用时，从应用自己的登录入口进入。
2. 网页端在微信可用时先显示扫码。桌面浏览器默认显示扫码，手机号、邮箱、企业 SSO 与账号密码的入口保留；未配置时显示明确说明，可重新检查。点「其他登录方式」下的图标可就地切换。
3. 微信、邮箱或企业 SSO 提示尚未配置时，请平台超管在「服务管理 → 登录方式」查看**客户端**这一列和渠道可用状态。配置就绪后，在卡片点「重新检查」继续登录。[微信扫码配置](auth-wechat.md) · [管理登录方式](integrations.md)

## 代码位置

- Cordis 注册与渠道装配见 [apps/console/auth/src/host.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/apps/console/auth/src/host.tsx)。
- 卡片、渠道切换与首屏选择见 [apps/console/auth/src/components/login-card.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/apps/console/auth/src/components/login-card.tsx)。
- 背景与布局见 [apps/console/auth/src/components/auth-layout.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/apps/console/auth/src/components/auth-layout.tsx)。
