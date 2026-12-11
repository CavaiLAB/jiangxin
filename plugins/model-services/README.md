# @jx/model-services

管理端的「模型服务」与「保险库」页面：接入云端与内网自托管模型供应商（合并预设与公开目录兼容供应商）、一键强制刷新公开参考目录、在保存供应商前实时从上游接口拉取最新可用模型、在集中化的「保险库」中按分类与环境加密保管多组 API Key 与配置变量（支持 `.env` 批量导入、受控查看明文、版本历史一键回滚与双向绑定引用）、配置模型多选模态能力与三位小数 Credit 倍率、勾选模型同事务自动上线、在线测试调用、向工作空间开放或下线。它是只有浏览器一半的 Cordis 插件，不带宿主 Node 一半，不进 DSH 的发行目录。

## 装在哪

装在管理端宿主，即 [`apps/console/`](../../apps/console/README.md) 的 `admin/` 入口。宿主在 `admin/src/host.ts` 里静态装配 `modelServicesPlugin`，并提供它要的两个服务：

| 服务 | 谁提供 | 插件拿它做什么 |
|---|---|---|
| `jx.pages` | `@jx/platform/standalone` 的独立宿主 | 登记页面：`id` 为 `models`，路由 `models`，放在侧栏「服务管理」下，名字是「模型服务」 |
| `jx.modelGatewayApi` | 管理端的 `admin/src/api.ts` | 读写 Kun 的模型服务管理接口，前缀 `/api/model-gateway/`，带网关的同源会话和防伪头 |

接口类型 `ModelGatewayApi` 和页面用的组件都从包的入口导出，管理端的单测直接引用。供应商图标按宿主的基路径取 `model-brands/<名字>.svg`，管理端把它们放在 `apps/console/admin/public/model-brands/`，许可文件在同一个目录。

页面怎么用，见[管理端的说明](../../apps/console/README.md)的「模型服务」。

## 构建与检查

包里只有源码，`exports` 直接指向 `src/index.ts`，没有自己的构建：管理端构建时由 Vite 打进 `apps/console/dist/admin/`。在仓库根：

```bash
pnpm --filter @jx/model-services typecheck
```

```bash
pnpm --filter @jx/console test
```

这个包自己只有类型检查。单测放在 `apps/console/admin/tests/`：模型目录、表单、供应商与模型的选择、供应商预设。全量检查见 [plugins 的说明](../README.md)。

## 现状

已有，在管理端里用。经 `@jx/platform/dsh` 原生装进 DSH 是规划，见[在平台上做开发](../../docs/11-development.md)第 4 节。
