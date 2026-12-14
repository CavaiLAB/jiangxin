# @jx/auth-bundle

匠心工业平台登录与初始化前后端配对组合包，按部署形态成套编排登录界面、首次初始化向导、单机/集群基础设施插件与全部独立登录渠道插件。

## 组合包对照（前后端成套）

| 前端组合包描述 | 配对 Kun 后端组合包 | 包含的前端 Cordis 插件 | 配对的 Kun 后端组件 |
|---|---|---|---|
| `authStandaloneBundle` | `kun.bundle.auth-standalone` | `@jx/auth-login`、`@jx/auth-setup`、`@jx/auth-setup-standalone`、`@jx/auth-password`、`@jx/auth-email`、`@jx/auth-sms`、`@jx/auth-wechat`、`@jx/auth-sso` | `kun.identity.setup`、`kun.identity.setup.standalone`、`kun.identity.auth.password`、`kun.identity.auth.email`、`kun.identity.auth.sms`、`kun.identity.auth.wechat`、`kun.identity.auth.sso` |
| `authClusterBundle` | `kun.bundle.auth-cluster` | `@jx/auth-login`、`@jx/auth-setup`、`@jx/auth-setup-cluster`、`@jx/auth-password`、`@jx/auth-email`、`@jx/auth-sms`、`@jx/auth-wechat`、`@jx/auth-sso` | `kun.identity.setup`、`kun.identity.setup.cluster`、`kun.identity.auth.password`、`kun.identity.auth.email`、`kun.identity.auth.sms`、`kun.identity.auth.wechat`、`kun.identity.auth.sso` |

调用 `mountAuthBundle(host.ctx, { mode, channels })` 可在构建期为 `/login` 与 `/admin` 两个宿主统一装配同一套组合包，并支持通过 `channels` 按需裁剪需要挂载的独立登录通道（如只装密码+邮箱、不装短信或微信）。

## 构建与检查

```bash
pnpm --filter @jx/auth-bundle check
pnpm --filter @jx/console test
```

## 现状

已有。
