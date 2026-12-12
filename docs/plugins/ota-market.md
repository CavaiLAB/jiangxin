# OTA 软件市场

## 功能介绍

`@jx/ota-market` 在匠心管理端以原生 Cordis 页面插件承载 OTA 软件市场，覆盖运行概览、应用与发布、发布包、群组与投放、终端与队列、运维中心、系统与审计七个模块。页面沿用匠心统一的视觉原语与会话防伪机制，经网关同源转发直接携带 S2S 身份调用后端，无需二次登录；可见菜单与新增、发布、投放、吊销等操作按钮由 Kun 的应用权限矩阵统一控制。

## 实例归属

一个 OTA 实例只使用一个数据卷。未绑定企业空间时，只有平台管理员切换到平台身份后才能管理。企业管理员即使启用了插件也无法查看平台的软件包或设备。企业自有市场需要独立实例、数据卷和指向该实例的受信网关路由。

## 如何使用

1. 平台管理员可直接打开 管理端的 OTA 总览（站内路径为 `/admin/?app=ota_market&section=ota-overview`）。已绑定专属实例的企业可在管理端顶部进入「应用中心」，找到「OTA 软件市场」卡片，点击启用并选择打开方式：
   - **嵌入系统菜单**：顶部一级模块栏出现「OTA 软件市场」，点击后左侧导航展示已授权的功能模块，并在同一工作区多页签栏内切换。
   - **在新标签页打开**：点击卡片的「打开应用」进入无主站顶栏的独立应用工作台（`/admin/?app=ota_market&section=ota-overview`），左侧直接展示应用品牌头与模块菜单。
2. 在「应用与发布」上传由 `ota pack` 生成的 .otapkg 文件。每个平台选一个包，同次上传的应用和版本应一致。可附带供用户手动安装的程序，再选择发布通道。
3. 在「群组与投放」维护终端群组、目标版本策略及分批灰度投放任务，按批次推进、暂停或回滚。
4. 在「终端与队列」查看在线设备、接入注册码与离线指令队列，支持审批终端、远程推送更新或排空指令。
5. 在「运维中心」与「系统与审计」查看服务探针、版本采用率、存储配置及不可篡改的操作审计链。

## 对接方式

管理操作经同源网关转到 OTA 服务。设备使用市场公布的 PublicBaseUrl 访问代理接口，设备必须能访问这个地址。本地默认使用 OTA 端口，可通过 JX_DEVENV_OTA_PUBLIC_BASE_URL 指定局域网地址。新建企业实例时单独设置 JX_DEVENV_OTA_TENANT_ID，已有卷不能通过修改变量转给其他企业。

## 代码位置

- [应用清单](https://github.com/CavaiLAB/jiangxin/blob/main/platform/apps/ota-market/application.json) 声明菜单、按钮、默认入口及网关路径。[注册模块](https://github.com/CavaiLAB/jiangxin/blob/main/platform/apps/ota-market/src/application.ts) 提供客户端和页面插件。

- 插件入口与七大模块路由注册见 [platform/apps/ota-market/src/index.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/platform/apps/ota-market/src/index.tsx)。
- 同源网关防伪与 API 客户端见 [platform/apps/ota-market/src/api.ts](https://github.com/CavaiLAB/jiangxin/blob/main/platform/apps/ota-market/src/api.ts)。
- 应用与版本发布见 [platform/apps/ota-market/src/apps.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/platform/apps/ota-market/src/apps.tsx)，群组与灰度投放见 [platform/apps/ota-market/src/groups.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/platform/apps/ota-market/src/groups.tsx)，终端与指令队列见 [platform/apps/ota-market/src/devices.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/platform/apps/ota-market/src/devices.tsx)。
