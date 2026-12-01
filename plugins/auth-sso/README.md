# @jx/auth-sso

认证页的企业单点登录渠道：按租户代码列出这家企业的身份源（OIDC、SAML 连接器），选一个发起登录。它是只有浏览器一半的 Cordis 插件，不进 DSH 的发行目录。

## 装在哪

构建时静态装进认证页，即 [`apps/console/auth/`](../../apps/console/auth/README.md) 的 `src/host.tsx`，不在运行时加载。插件向 `jx.auth.channels` 登记一个渠道：

| `id` | 位置 | 什么时候显示 |
|---|---|---|
| `sso` | 内嵌面板（`inline`），`order` 10 | 一直显示 |

面板组件是 `SsoConnectors`。它经认证流程内核交给它的受限接口取连接器（`api.listConnectors`）、发起登录（`api.beginConnector`）；上游地址由内核校验，顶层跳转也由内核做，插件不碰。上游回来以后的落点页 `/login/connector/{connectorId}` 属于内核，不在这个包里。见[认证页的说明](../../apps/console/auth/README.md)的「有什么」与「页面守的规矩」。

## 构建与检查

包里只有源码，没有自己的构建：认证页构建时打进 `apps/console/dist/auth/`。在仓库根：

```bash
pnpm --filter @jx/auth-sso check
```

```bash
pnpm --filter @jx/console test
```

这个包的 `check` 只做类型检查。单测放在 `apps/console/auth/tests/`。单点登录走到上游再回来的浏览器流程要真实的身份服务，在本机对着 Kun 的联调环境跑，见认证页的说明「验收」。

## 现状

已有。
