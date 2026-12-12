# 认证与初始化组合包

## 功能介绍

`@jx/auth-bundle` 是匠心工业平台前后端成套的认证与初始化插件组合包。它按单机版（`authStandaloneBundle`，配对后端 `kun.bundle.auth-standalone`）与集群版（`authClusterBundle`，配对后端 `kun.bundle.auth-cluster`）两种形态成套编排登录界面、首次初始化向导、单机/集群基础设施插件以及账号密码、邮箱、手机短信、微信小程序、单点登录五个独立渠道插件。

## 如何使用

在认证页宿主（`/login`）与管理端宿主（`/admin`）中统一调用 `mountAuthBundle(host.ctx, { mode, channels })` 静态装配。构建或装配时可通过 `mode`（`standalone` / `cluster` / `all`）与 `channels` 按部署形态和企业所需的登录通道灵活裁剪。

## 代码位置

- 单机与集群组合包清单及挂载入口见 [platform/plugins/auth-bundle/src/index.ts](https://github.com/CavaiLAB/jiangxin/blob/main/platform/plugins/auth-bundle/src/index.ts)。
