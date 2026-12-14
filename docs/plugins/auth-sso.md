# 企业单点登录

## 功能介绍

`@jx/auth-sso` 把当前企业配置的 OIDC 或 SAML 身份源接入登录卡片，支持按企业域名登录，也能在开放搜索时按名称查找企业。

## 如何使用

1. 先为企业配置可用的身份源，并在「服务管理 → 登录方式」为对应端开放企业 SSO。
2. 在卡片选「企业 SSO」，确认预填的企业域名或填写租户代码。允许搜索时也可按企业名称查找。
3. 点「前往企业登录页面」。有多个身份源时先选一个，在企业页面完成认证，再按提示回到匠心。

## 代码位置

- 渠道注册见 [platform/plugins/auth-sso/src/index.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/platform/plugins/auth-sso/src/index.tsx)。
- 域名、企业搜索与身份源选择见 [platform/plugins/auth-sso/src/SsoCompact.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/platform/plugins/auth-sso/src/SsoCompact.tsx)。
