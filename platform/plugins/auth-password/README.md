# @jx/auth-password

认证页的账号密码登录渠道。它是只有浏览器一半的 Cordis 插件，不进 DSH 的发行目录。

## 装在哪

构建时静态装进认证页，即 [`apps/console/auth/`](../../../apps/console/auth/README.md) 的 `src/host.tsx`，不在运行时加载。插件向 `jx.auth.channels` 登记一个渠道：

| `id` | 位置 | 什么时候显示 |
|---|---|---|
| `account` | 主标签页（`tab`），`order` 10；`method` 是 `password` | 登录方式目录给了 `methods`（后台配的方式与顺序）时它列了才显示，没给时一直显示 |

登录走认证流程内核交给它的受限接口 `api.loginWithPassword`。紧凑排版（客户端登录窗口，授权请求带 `display=popup`）下只有身份服务的登录方式目录列了账号密码才出现，表单同一个，换成填充式的框，配了协议时要勾选才能登录。插件拿不到 `LoginTicket` 和 `returnUrl`，也不做顶层跳转，见[认证页的说明](../../../apps/console/auth/README.md)的「页面守的规矩」。包里另外导出表单组件 `PasswordForm`：单点登录的落点页在绑定账号以前，用它核验这家企业的账号密码。

## 构建与检查

包里只有源码，没有自己的构建：认证页构建时打进 `apps/console/dist/auth/`。在仓库根：

```bash
pnpm --filter @jx/auth-password check
```

```bash
pnpm --filter @jx/console test
```

这个包的 `check` 只做类型检查。单测放在 `apps/console/auth/tests/`。账号密码登录在真实浏览器里的流程要真实的身份服务，在本机对着 Kun 的联调环境跑，见认证页的说明「验收」。

## 现状

已有。
