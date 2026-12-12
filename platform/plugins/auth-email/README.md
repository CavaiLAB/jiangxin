# @jx/auth-email

匠心工业平台邮箱验证码登录与网页邮箱注册渠道插件（前后端配对后端组件 `kun.identity.auth.email`）。它是纯浏览器的 Cordis 插件，不进 DSH 的发行目录。

## 装在哪

静态装配进 [`@jx/auth-bundle`](../auth-bundle/README.md)，供认证页 [`apps/console/auth/`](../../../apps/console/auth/README.md) 与管理端 [`apps/console/admin/`](../../../apps/console/admin/README.md) 共用；与手机短信插件 [`@jx/auth-sms`](../auth-sms/README.md) 物理隔离，可单独挂载或卸载。插件向 `jx.auth.channels` 登记两个入口：

| `id` | 位置 | 什么时候显示 |
|---|---|---|
| `email` | 次级入口（`secondary`），`order` 20；`method` 是 `email` | 后端挂载并启用了 `kun.identity.auth.email` 渠道 |
| `register` | 独立动作入口（`action`），`order` 10 | 后端开放了邮箱注册（可通过 `createAuthEmailPlugin({ includeRegistration: false })` 关闭前端入口） |

支持企业邮箱后缀白名单（`emailPolicy`）即时校验，以及输入匹配 `sso.emailDomains` 的企业邮箱时自动提示一键分流至企业单点登录（`@jx/auth-sso`）。插件只通过认证流程内核授予的受限接口 `api.requestCode`、`api.loginWithCode`、`api.registerWithCode` 交互，不接触 `LoginTicket` 或 `returnUrl`。

## 构建与检查

```bash
pnpm --filter @jx/auth-email check
pnpm --filter @jx/console test
```

## 现状

已有。
