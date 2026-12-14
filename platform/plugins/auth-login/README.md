# @jx/auth-login

匠心工业平台登录界面插件（前后端配对后端组件 `kun.identity.auth.ui`）。它是纯浏览器的 Cordis 插件，不进 DSH 的发行目录。

## 装在哪

静态装配进 [`@jx/auth-bundle`](../auth-bundle/README.md)，同时供认证页 [`apps/console/auth/`](../../../apps/console/auth/README.md)（`/login`）与管理端 [`apps/console/admin/`](../../../apps/console/admin/README.md)（`/admin`）共用：

- **`CardView`**：承载 OIDC 授权登录卡片与桌面/嵌入式弹窗紧凑卡片，从 `ctx['jx.auth.channels']` 读取当前已挂载且身份服务已开放的登录渠道并驱动切换、记住上次方式、服务条款与隐私协议勾选。
- **`ConsoleView`**：承载管理端分栏登录视图，按 `tab`、`inline`、`secondary`、`action` 四个插槽自动编排已挂载的登录渠道插件，并统一接管多工作空间选择与强制改密流程。
- **`./shell`**：向认证宿主与登录初始化插件 [`@jx/auth-setup`](../auth-setup/README.md) 提供共用的品牌外壳 `AuthLayout`、多语言上下文 `I18nProvider`、提示与改密原语，遵守 `style-src 'self'` 严格 CSP（零内联样式）。

## 构建与检查

```bash
pnpm --filter @jx/auth-login check
pnpm --filter @jx/console test
```

## 现状

已有。
