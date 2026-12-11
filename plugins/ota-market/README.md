# OTA 软件市场插件

`@jx/ota-market` 通过 `jx.pages` 在匠心管理端注册应用级原生功能模块（运行概览、应用与发布、发布包、群组与投放、终端与队列、运维中心、系统与审计），经网关同源 `/api/apps/ota/*` 通道免二次登录调用 OTA 服务，并按 Kun 下发的菜单与操作权限动态控制界面与按钮。见[使用说明](../../docs/plugins/ota-market.md)。

本地运行类型检查：

```sh
pnpm --filter @jx/ota-market typecheck
```
