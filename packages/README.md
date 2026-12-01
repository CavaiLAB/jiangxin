# packages：前端共享库与构建工具

本目录只放**共享库与工具**（不是 Cordis 插件）；全部业务功能插件、DSH 宿主插件与认证渠道插件都在 [`plugins/`](../plugins/README.md)。

| 包 | 包名 | 是什么 |
|---|---|---|
| [`ui-kit/`](ui-kit/README.md) | `@jx/ui-kit` | 匠心界面组件库：在 DSH 原语（`@deepseek-ai/dsh-client-ui-primitives`）与 `--dsw-*` 变量之上补齐业务表单、反馈、抽屉与数据表格组件，管理端、认证页与 DSH 插件共用同一套组件 |
| [`platform/`](platform/README.md) | `@jx/platform` | 平台前端契约（`jx.api`、`jx.session`、`jx.pages`、`jx.auth.channels`）与独立浏览器 Cordis 宿主 SDK（兼容 DSH `slots`/`locale` 形态，引入 DSH 主题与 `@jx/brand-theme` 静态配色表） |
| [`plugin-build/`](plugin-build/README.md) | `@jx/plugin-build` | 在 DSH 仓库之外构建 DSH 插件包（`brand-theme`、`enterprise-workbench` 等）的构建脚本 `jx-dsh-plugin-build`（esbuild + lightningcss + Tailwind CLI） |

所有包与插件共享仓库根的 pnpm 工作区（`pnpm-workspace.yaml`、`pnpm-lock.yaml`），通过 catalog 统一钉死 DSH `0.2.2-rc.5`、React `18.3.1` 与构建测试工具链，和 `distribution/package.json` 保持一致。

## 安装与检查

在仓库根目录运行：

```bash
pnpm install --frozen-lockfile
pnpm run check
```

也可按包单独检查：

```bash
pnpm --filter @jx/ui-kit check
pnpm --filter @jx/platform check
pnpm --filter @jx/plugin-build test
```

## 边界约定

- **不是插件**：`packages/*` 不注册 Cordis 插件行，也不单独装进 `distribution/`；用它们的插件或应用在构建时打入实际用到的代码。
- **统一 DSH 规范**：全部组件只使用 DSH 语义变量 `--dsw-*` 与 React 18（`forwardRef`），不再维护独立于 DSH 的第二套组件或 `--jx-*` 变量表。
- **变更打包**：改了 `@jx/ui-kit` 或 `@jx/plugin-build`，在仓库根跑 `distribution/scripts/vendor-packages.sh`（要联网），把 `distribution/vendor/` 下的 tarball、`distribution/package.json`、`distribution/package-lock.json` 和它生成的 `distribution/patches/70-*.yml`、`80-*.yml` 一起提交；生成的补丁不要手改。见 [distribution/README.md](../distribution/README.md#插件包怎么装进来)。
