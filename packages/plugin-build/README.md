# @jx/plugin-build

在 DSH 仓库之外构建匠心 DSH 插件包（`plugins/brand-theme`、`plugins/enterprise-workbench` 等）的独立构建工具，对外提供命令行 `jx-dsh-plugin-build`。

## 产物格式

在插件包目录运行 `jx-dsh-plugin-build`（或 `jx-dsh-plugin-build --watch`），按约定构建两半：

| 源码 | 产物 | 说明 |
|---|---|---|
| `src/index.ts` | `lib/index.js` | 宿主一半，Node 中运行的 ESM；所有裸模块外置，运行时从 DSH 安装目录解析 |
| `src/client/index.ts(x)` | `lib/client.js` | 浏览器一半，输出 DSH 客户端模块懒工厂 `window.__ModuleLoader__.load({ id, factory })`；`DSH_PLATFORM_MODULES` 里的共享模块外置，其余打入包内 |
| `src/client/**/*.module.css` | 打入 `lib/client.js` | 经 lightningcss 编译为带稳定相对路径哈希的类名表，运行时注入 `<style data-plugin="<包名>">`；`*.global.css` 原样注入 |
| `*.tailwind.css` | 打入 `lib/client.js` | 先经 `@tailwindcss/cli` 编译，再交给 lightningcss 注入 |
| `src/client/assets/*` | `lib/assets/<名>-<摘要>.<扩展名>` | 静态图片输出为 `require.asset('plugins/<包名>/assets/…')` |

## 升级 DSH 时核对

升级 DSH 版本时需对照新版 DSH 源码核对 `src/build-plugin.mjs` 两处：

1. `DSH_PLATFORM_MODULES`：与 DSH 源码 `packages/client/web/src/platform.ts` 里的共享模块表一致；
2. 客户端模块懒工厂外壳格式：与 DSH 源码 `packages/client/modules/README.md` 一致。

## 检查

```bash
pnpm --filter @jx/plugin-build test
```
