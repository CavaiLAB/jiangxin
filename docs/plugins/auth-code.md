# 手机号与邮箱验证码

## 功能介绍

`@jx/auth-code` 提供手机号登录、邮箱验证码登录，以及开放注册时的网页邮箱注册入口。

## 如何使用

1. 平台超管在「服务管理 → 集成中心」为手机或邮箱验证码登录绑定投递模板，再在「登录方式」为对应端开放该渠道。
2. 在卡片选「手机号」或「邮箱」，填写接收地址，点「获取验证码」。输入收到的验证码，按页面提示勾选协议并登录。
3. 如果平台开放了邮箱注册，从网页登录卡片的注册入口进入。

## 代码位置

- 三个渠道入口见 [plugins/auth-code/src/index.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/auth-code/src/index.tsx)。
- 手机号和邮箱登录卡片见 [plugins/auth-code/src/CompactCodeLogin.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/auth-code/src/CompactCodeLogin.tsx)。
- 验证码与注册流程见 [plugins/auth-code/src/CodeLogin.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/auth-code/src/CodeLogin.tsx)。
