# OTA 软件市场

## 功能介绍

`@jx/ota-market` 在匠心管理端以原生 Cordis 页面插件承载 OTA 软件市场，覆盖运行概览、应用与发布、发布包、群组与投放、终端与队列、运维中心、系统与审计七个模块。页面沿用匠心统一的视觉原语与会话防伪机制，经网关同源转发直接携带 S2S 身份调用后端，无需二次登录；可见菜单与新增、发布、投放、吊销等操作按钮由 Kun 的应用权限矩阵统一控制。

## 如何使用

1. 在管理端顶部进入「应用中心」，找到「OTA 软件市场」卡片，点击启用并选择打开方式：
   - **嵌入系统菜单**：顶部一级模块栏出现「OTA 软件市场」，点击后左侧导航展示已授权的功能模块，并在同一工作区多页签栏内切换。
   - **在新标签页打开**：点击卡片的「打开应用」进入无主站顶栏的独立应用工作台（`/admin/?standaloneApp=ota-market`），左侧直接展示应用品牌头与模块菜单。
2. 在「应用与发布」登记应用、上传多平台安装包并调整通道、推荐版本或吊销异常版本；可将多个应用版本组合为「发布包」统一交付。
3. 在「群组与投放」维护终端群组、目标版本策略及分批灰度投放任务，按批次推进、暂停或回滚。
4. 在「终端与队列」查看在线设备、接入注册码与离线指令队列，支持审批终端、远程推送更新或排空指令。
5. 在「运维中心」与「系统与审计」查看服务探针、版本采用率、存储配置及不可篡改的操作审计链。

## 代码位置

- 插件入口与七大模块路由注册见 [plugins/ota-market/src/index.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/ota-market/src/index.tsx)。
- 同源网关防伪与 API 客户端见 [plugins/ota-market/src/api.ts](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/ota-market/src/api.ts)。
- 应用与版本发布见 [plugins/ota-market/src/apps.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/ota-market/src/apps.tsx)，群组与灰度投放见 [plugins/ota-market/src/groups.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/ota-market/src/groups.tsx)，终端与指令队列见 [plugins/ota-market/src/devices.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/ota-market/src/devices.tsx)。
