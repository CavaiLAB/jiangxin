# 连接器账号与管理

## 功能介绍

`@jx/connections` 包含两个 Cordis 入口。成员可以连接、重新授权或断开第三方账号，管理员可以开放连接器、收回连接和查阅用量。

## 如何使用

**工作空间管理员**在管理端进「工作空间管理 → 连接器」，开放所需连接器。点一项可查连接成员和合计用量。

**成员**登录后打开身份服务的 `/login/account/connections`，选择工作空间已开放的连接器，前往第三方完成授权。回来后可查看结果、重新授权或断开。

## 代码位置

- 成员账号入口见 [platform/plugins/connections/src/account.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/platform/plugins/connections/src/account.tsx)。
- 工作空间管理入口见 [platform/plugins/connections/src/admin.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/platform/plugins/connections/src/admin.tsx)。
