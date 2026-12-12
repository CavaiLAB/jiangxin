# @jx/auth-sms

匠心工业平台手机短信验证码登录渠道插件（前后端配对后端组件 `kun.identity.auth.sms`）。它是纯浏览器的 Cordis 插件，不进 DSH 的发行目录。

## 装在哪

静态装配进 [`@jx/auth-bundle`](../auth-bundle/README.md)，供认证页 [`apps/console/auth/`](../../../apps/console/auth/README.md) 与管理端 [`apps/console/admin/`](../../../apps/console/admin/README.md) 共用；与邮箱插件 [`@jx/auth-email`](../auth-email/README.md) 物理隔离，可单独挂载或卸载。插件向 `jx.auth.channels` 登记 `sms` 主标签页入口（`placement: 'tab'`，`order: 20`，`method: 'sms'`），开不开取决于身份服务是否挂载并启用了 `kun.identity.auth.sms`。

## 构建与检查

```bash
pnpm --filter @jx/auth-sms check
pnpm --filter @jx/console test
```

## 现状

已有。
