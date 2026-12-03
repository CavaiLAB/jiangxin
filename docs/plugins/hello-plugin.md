# 班次交接示例

## 功能介绍

`@jx/hello-plugin` 展示一个侧栏入口、一页表单和读写记录的宿主接口。它使用内存中的示例数据，重启 DSH 会恢复初始记录。

## 如何使用

按[快速上手](../18-quickstart.md)装好依赖后，在仓库根运行 `pnpm run dev:plugin`。打开打印的地址，点侧栏「班次交接」，填一条记录并点「新增」。要基于它创建自己的插件，运行 `pnpm run new:plugin -- shift-log --title 交接日志`。

## 代码位置

- 后端接口见 [examples/hello-plugin/src/index.ts](https://github.com/CavaiLAB/jiangxin/blob/main/examples/hello-plugin/src/index.ts)。
- 表单与记录表见 [examples/hello-plugin/src/client/HandoverPage.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/examples/hello-plugin/src/client/HandoverPage.tsx)。
