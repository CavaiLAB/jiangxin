# 邮箱登录与注册

## 功能介绍

`@jx/auth-email` 是独立的邮箱验证码登录与网页自助邮箱注册渠道插件（配对后端组件 `kun.identity.auth.email`），与手机短信插件物理分离，可按需独立挂载或卸载。插件支持企业邮箱后缀白名单即时校验，并在输入匹配企业单点登录域名的工作邮箱时智能引导一键切换至企业单点登录。

## 如何使用

从登录界面选择「邮箱」，输入企业邮箱并获取六位邮件验证码完成身份核验；开放自助注册时，点击「注册账号」填写邮箱、用户名与密码并验证邮件即可创建新账号。

## 代码位置

- 邮箱登录与注册渠道入口见 [platform/plugins/auth-email/src/index.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/platform/plugins/auth-email/src/index.tsx)。
- 网页端邮箱验证码与注册表单见 [platform/plugins/auth-email/src/EmailLogin.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/platform/plugins/auth-email/src/EmailLogin.tsx)。
- 客户端紧凑卡片邮箱登录见 [platform/plugins/auth-email/src/CompactEmailLogin.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/platform/plugins/auth-email/src/CompactEmailLogin.tsx)。
