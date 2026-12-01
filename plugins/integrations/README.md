# @jx/integrations

管理端的「集成中心」页面：云供应商账号、短信与邮件模板、投递场景的绑定。它是只有浏览器一半的 Cordis 插件，不带宿主 Node 一半，不进 DSH 的发行目录。

## 装在哪

装在管理端宿主，即 [`apps/console/`](../../apps/console/README.md) 的 `admin/` 入口。宿主在 `admin/src/host.ts` 里静态装配 `integrationsPlugin`，并提供它要的两个服务：

| 服务 | 谁提供 | 插件拿它做什么 |
|---|---|---|
| `jx.pages` | `@jx/platform/standalone` 的独立宿主 | 登记页面：`id` 为 `integrations`，路由 `providers`、`sms`、`email`，放在侧栏「服务管理」下，名字是「集成中心」 |
| `jx.integrationsApi` | 管理端的 `admin/src/api.ts` | 读写运营接口，前缀 `/api/integrations/`，由网关转发到 Kun |

接口类型 `IntegrationsApi` 和页面用的组件都从包的入口导出。页面怎么用，见[管理端的说明](../../apps/console/README.md)的「集成中心」。

## 构建与检查

包里只有源码，`exports` 直接指向 `src/index.ts`，没有自己的构建：管理端构建时由 Vite 打进 `apps/console/dist/admin/`。在仓库根：

```bash
pnpm --filter @jx/integrations typecheck
```

```bash
pnpm --filter @jx/console test
```

这个包自己只有类型检查。单测放在 `apps/console/admin/tests/`：页面本身在 `integrations.test.tsx`，路由在 `console-routing.test.tsx`。全量检查见 [plugins 的说明](../README.md)。

## 现状

已有，在管理端里用。经 `@jx/platform/dsh` 原生装进 DSH 是规划，见[在平台上做开发](../../docs/11-development.md)第 4 节。
