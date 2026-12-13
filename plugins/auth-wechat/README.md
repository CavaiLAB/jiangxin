# @jx/auth-wechat

认证页的微信扫码登录渠道：电脑上显示小程序码，用户在微信里确认以后，浏览器接着走登录流程。包里两部分：

| 部分 | 是什么 |
|---|---|
| `src/` | 认证页上的渠道插件，只有浏览器一半的 Cordis 插件 |
| [`miniprogram/`](miniprogram/README.md) | 微信里打开的确认页（小程序），不在 pnpm 工作区里，单独测试和发布 |

两部分都不进 DSH 的发行目录。

## 装在哪

渠道插件构建时静态装进认证页，即 [`apps/console/auth/`](../../../apps/console/auth/README.md) 的 `src/host.tsx`，不在运行时加载。插件向 `jx.auth.channels` 登记一个渠道：

| `id` | 位置 | 什么时候显示 |
|---|---|---|
| `wechat` | 下方的次级入口（`secondary`），`order` 10；`method` 是 `wechat` | 身份服务开了微信渠道；目录给了 `methods` 时还要它列了 |

组件 `WechatLogin` 经认证流程内核交给它的受限接口取这一次登录的小程序码（`api.startWechat`），再轮询确认的结果（`api.pollWechat`）。紧凑排版（客户端登录窗口，授权请求带 `display=popup`）下换成 `WechatScan`：扫码框带四角描边与扫描线，取码与轮询是同一套，已扫等手机上确认（身份服务回 `scanned` 时）、过期都在扫码框里显示；在「其他登录方式」一排里叫「微信扫码」。插件拿不到 `LoginTicket` 和 `returnUrl`，也不做顶层跳转，见[认证页的说明](../../../apps/console/auth/README.md)的「页面守的规矩」。小程序与身份服务怎么配，见 [miniprogram 的说明](miniprogram/README.md)。

## 构建与检查

渠道插件只有源码，没有自己的构建：认证页构建时打进 `apps/console/dist/auth/`。在仓库根：

```bash
pnpm --filter @jx/auth-wechat check
```

```bash
pnpm --filter @jx/console test
```

这个包的 `check` 只做类型检查。单测放在 `apps/console/auth/tests/`；扫码登录在真实浏览器里的回归是 `pnpm --filter @jx/console e2e:channels`，见认证页的说明「装、检查、构建」。

小程序在自己的目录里测试与预览构建，只用 Node 自带模块：

```bash
cd plugins/auth-wechat/miniprogram
node --test tests/*.test.cjs
node prepare.mjs --preview
```

CI 的 `frontend` 工作流也跑这两条。

## 现状

已有。小程序随部署方自己的小程序发布，用真机扫码的验收见 [miniprogram 的说明](miniprogram/README.md)。
