# @jx/auth-code

认证页的验证码渠道：短信验证码登录、邮箱验证码登录、邮箱注册。它是只有浏览器一半的 Cordis 插件，不进 DSH 的发行目录。

## 装在哪

构建时静态装进认证页，即 [`apps/console/auth/`](../../apps/console/auth/README.md) 的 `src/host.tsx`，不在运行时加载。插件向 `jx.auth.channels` 登记三个渠道，开不开取决于身份服务返回的渠道配置：

| `id` | 位置 | 什么时候显示 |
|---|---|---|
| `sms` | 主标签页（`tab`），`order` 20；`method` 是 `sms` | 身份服务开了短信渠道；目录给了 `methods` 时还要它列了 |
| `email` | 下方的次级入口（`secondary`），`order` 20；`method` 是 `email` | 身份服务开了邮件渠道；目录给了 `methods` 时还要它列了 |
| `register` | 独立入口（`action`），`order` 10；不是登录方式，不填 `method` | 身份服务开了注册 |

紧凑排版（客户端登录窗口，授权请求带 `display=popup`）下短信与邮箱换成 `CompactCodeLogin`：一页里填账号、获取验证码、填码登录，配了协议时要勾选才能登录；注册不出现在紧凑排版里。三个渠道在网页登录页共用组件 `CodeLogin`（按 `mode` 分成 `sms`、`email`、`register`），经认证流程内核交给它的受限接口 `api.requestCode`、`api.loginWithCode`、`api.registerWithCode` 发码、登录和注册。验证码的有效期和重发间隔取自服务端。插件拿不到 `LoginTicket` 和 `returnUrl`，也不做顶层跳转，见[认证页的说明](../../apps/console/auth/README.md)的「页面守的规矩」。

## 构建与检查

包里只有源码，没有自己的构建：认证页构建时打进 `apps/console/dist/auth/`。在仓库根：

```bash
pnpm --filter @jx/auth-code check
```

```bash
pnpm --filter @jx/console test
```

这个包的 `check` 只做类型检查。单测放在 `apps/console/auth/tests/`，验证码与注册的用例在 `channels.test.tsx`；注册与短信登录在真实浏览器里的回归是 `pnpm --filter @jx/console e2e:channels`，见认证页的说明「装、检查、构建」。

## 现状

已有。
