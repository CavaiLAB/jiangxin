# 微信扫码登录

## 功能介绍

`@jx/auth-wechat` 提供电脑上的扫码界面和微信小程序里的确认页。身份服务签发当次登录的小程序码，并将手机上确认的身份交回发起登录的浏览器。

## 如何使用

1. 部署方按[小程序配置说明](https://github.com/CavaiLAB/jiangxin/blob/main/platform/plugins/auth-wechat/miniprogram/README.md)配置身份服务、Redis、小程序凭据和合法域名。平台超管在「服务管理 → 登录方式」为需要的端开放微信扫码。
2. 在登录卡片打开「微信扫码」，用微信扫一扫，在手机点「授权手机号并登录」。账号需要有匹配的已验证手机号。
3. 回到电脑继续登录或选择工作空间。码过期时点「点击刷新」重新取码。

## 代码位置

- 渠道注册见 [platform/plugins/auth-wechat/src/index.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/platform/plugins/auth-wechat/src/index.tsx)。
- 取码、轮询与扫码状态见 [platform/plugins/auth-wechat/src/WechatLogin.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/platform/plugins/auth-wechat/src/WechatLogin.tsx)。
- 手机确认页见 [platform/plugins/auth-wechat/miniprogram/miniprogram/pages/confirm/index.js](https://github.com/CavaiLAB/jiangxin/blob/main/platform/plugins/auth-wechat/miniprogram/miniprogram/pages/confirm/index.js)。
