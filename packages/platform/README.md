# @jx/platform

匠心前端的平台契约层与独立浏览器 Cordis 宿主 SDK。让同一套基于 Cordis、DSH 原语与 `@jx/ui-kit` 编写的业务插件，既能运行在独立 Web 宿主（管理端 `/admin/`、认证页 `/login/`），也为后续原生挂载到 DSH 客户端预留统一契约。

## 导出入口

| 子路径 | 内容 |
|---|---|
| `@jx/platform/contracts` | Cordis 服务契约与类型声明：`jx.api`（含 `JxRequestError`、`RequestError`）、`jx.session`、`jx.pages`（管理端页面插件登记）、`jx.auth.channels`（认证渠道插件登记；`method` 说这个渠道是登录方式目录里的哪一种，目录给了后台配的方式与顺序时两种排版都照它显示、排先后；渠道可另登记紧凑排版用的 `compact`，视图属性里的 `compact` 是内核给紧凑排版画好的共用部分） |
| `@jx/platform/standalone` | 独立浏览器宿主 `createStandaloneHost`（提供与 DSH 同名同形的 `slots` 与 `locale` 服务、以及 `jx.pages`、`jx.auth.channels`）、`createSameOriginApi`、`applyThemeScheme`、`mountIconSprite` |
| `@jx/platform/theme.css` | 独立宿主静态主题样式入口：依次引入 DSH 的 `design-platform.css`、`base.css`、`corner-shape.css`、`focus.css`、`scrollbar.css`，再叠加由 `@jx/brand-theme/palette` 在构建期生成的 `brand-palette.css`，并附带 CSP 安全的图标精灵隐藏规则 |
| `@jx/platform/dsh-primitives` | 独立宿主使用的 `@deepseek-ai/dsh-client-ui-primitives` 轻量出口：只重导出核心界面原语与图标，避开上游主入口携带的 `shiki`/`katex`/`markdown` 等对话重型依赖；Vite/Vitest 将 `@deepseek-ai/dsh-client-ui-primitives` 指向此出口，构建为 DSH 插件时由 `jx-dsh-plugin-build` 外置到 DSH 共享模块表 |

## 品牌配色同步

`src/standalone/brand-palette.css` 由 `scripts/gen-brand-css.mjs` 从 `plugins/brand-theme/src/client/palette.ts` 生成，不要手工修改。调整品牌配色后执行：

```bash
pnpm --filter @jx/platform run gen:brand-css
pnpm --filter @jx/platform check
```

单测 `tests/brand-palette.test.ts` 会校验生成的静态 CSS 与 `plugins/brand-theme` 的配色表逐字节同步，避免两处漂移。

## 黄金验收测试

`tests/standalone-host.test.tsx` 在不启动 DSH 进程的情况下，将 `plugins/enterprise-workbench/src/client/index.tsx` **原封不动**挂载进 `createStandaloneHost`，验证：

- 侧栏与主区域插槽正常注册与渲染；
- DSH 弹窗（`Modal`）与 `@jx/ui-kit` 组件正常交互；
- 图标精灵挂载不产生内联 `style` 属性（满足认证页严格 CSP）；
- 深浅色切换同步到 `body[data-ds-dark-theme]`。
