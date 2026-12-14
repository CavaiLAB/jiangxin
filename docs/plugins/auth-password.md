# 账号密码登录

## 功能介绍

`@jx/auth-password` 提供账号密码表单。身份服务决定能否用该方式登录，同一表单也供企业单点登录绑定现有账号时使用。

## 如何使用

从登录卡片选「账号密码」。如果当前只有这一种方式，卡片会直接显示表单。填入用户名、手机号或邮箱及密码，按提示勾选协议，点「登录」。需要选择工作空间或设置新密码时，按下一页提示继续。

## 代码位置

- 渠道注册见 [platform/plugins/auth-password/src/index.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/platform/plugins/auth-password/src/index.tsx)。
- 账号和密码表单见 [platform/plugins/auth-password/src/PasswordForm.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/platform/plugins/auth-password/src/PasswordForm.tsx)。
