# 设备台账样板

## 功能介绍

`@jx/enterprise-workbench` 是随发行目录提供的企业插件样板。它用一组示例设备演示如何把宿主数据接口、工作区侧栏和整页表格接起来。

## 如何使用

打开匠心工作区，点侧栏的「设备台账」。可按状态或车间筛选，用「更多筛选」组合条件，再点「导出」。开发时也可从仓库根运行 `pnpm run dev:plugin -- plugins/enterprise-workbench`，用终端打印的地址查看。

## 代码位置

- 宿主数据接口见 [plugins/enterprise-workbench/src/index.ts](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/enterprise-workbench/src/index.ts)。
- 设备台账页面见 [plugins/enterprise-workbench/src/client/WorkbenchPage.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/enterprise-workbench/src/client/WorkbenchPage.tsx)。
