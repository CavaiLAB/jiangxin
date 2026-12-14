# 手机短信登录

## 功能介绍

`@jx/auth-sms` 是独立的手机短信验证码登录渠道插件（配对后端组件 `kun.identity.auth.sms`），与邮箱登录插件物理隔离，可单独装配或裁剪。插件提供网页主标签页与客户端紧凑卡片两种短信验证码登录表单，重发倒计时与限流等待时间均对齐服务端策略。

## 如何使用

从登录界面选择「手机号登录」或紧凑卡片中的「手机号」，填写已验证的手机号码获取六位短信验证码，核验通过后进入工作空间。

## 代码位置

- 手机短信渠道注册入口见 [platform/plugins/auth-sms/src/index.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/platform/plugins/auth-sms/src/index.tsx)。
- 网页端手机短信登录表单见 [platform/plugins/auth-sms/src/SmsLogin.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/platform/plugins/auth-sms/src/SmsLogin.tsx)。
- 客户端紧凑卡片短信登录见 [platform/plugins/auth-sms/src/CompactSmsLogin.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/platform/plugins/auth-sms/src/CompactSmsLogin.tsx)。
