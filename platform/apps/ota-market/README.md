# OTA 软件市场插件

`@jx/ota-market` 通过 `jx.pages` 在匠心管理端注册应用级原生功能模块（运行概览、应用与发布、发布包、群组与投放、终端与队列、运维中心、系统与审计），经网关同源 `/api/apps/ota/*` 通道免二次登录调用 OTA 服务，并按 Kun 下发的菜单与操作权限动态控制界面与按钮。见[使用说明](../../../docs/plugins/ota-market.md)。

本地运行类型检查：

```sh
pnpm --filter @jx/ota-market typecheck
```

## 注册与发布

管理端构建时发现 [注册模块](src/application.ts)，并从 [应用清单](application.json) 读取入口、菜单和按钮。变更后在仓库根目录执行 `node tools/export-applications.mjs <空目录>`。将导出的 JSON 与管理端一起发布到身份服务的 `applications/` 目录。服务端仍需校验当前身份和实例归属。
