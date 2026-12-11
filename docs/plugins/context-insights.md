# 上下文洞察

## 功能介绍

`@jx/context-insights` 随发行目录默认启用，结合并净化自开源项目 `bowenliang123/dsh-context`（`Apache-2.0`），移除全部外网价格拉取、版本轮询与赞助外链，满足企业与沙箱工作区的零外连基线。全局跨会话洞察大盘已整合进左侧栏「个人资料」页，本插件默认专注于对话内的会话级深度观测：

- 单会话顶栏「上下文」与「编队」页签：拆解当前会话的上下文窗口占用组成（系统提示、工具定义、用户输入、规则注入、技能指令、助手输出与工具输出），展示逐请求上下文水位时间线、压缩与模型切换节点、文件读写统计、命令耗时以及父子会话编队树。
- 可选的独立侧栏全局面板（默认关闭，需要单独拆分侧栏入口时可通过后端策略将 `showOverviewPanel` 设为 `true`）。

## 如何使用

1. 点击工作区左侧栏的「上下文洞察」入口，可在主区域查看跨工作区的全局上下文与工具使用大盘，并在右上角切换统计时间窗口。
2. 进入任意对话后，点击会话顶栏的「上下文」页签可查看该会话实时上下文窗口水位、逐请求增长曲线以及读写过的文件和执行过的命令；当会话派生了子代理时，切换到「编队」页签可查看各子会话的 Token 消耗与状态。
3. 平台管理员可在管理端「智能中心 -> DSH 运行时与插件」中统一调整该插件的默认挂载位置（全部启用或仅会话顶栏）、是否展示编队页签以及默认统计周期，无需终端用户自行配置。

## 代码位置

- 宿主插件入口与后端策略配置项见 [plugins/context-insights/src/index.ts](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/context-insights/src/index.ts)。
- 会话事件流上下文组成估算、时间线与父子编队折叠引擎见 [plugins/context-insights/src/host/insightsEngine.ts](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/context-insights/src/host/insightsEngine.ts)。
- 浏览器侧栏面板与对话顶栏页签注册见 [plugins/context-insights/src/client/index.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/context-insights/src/client/index.tsx)。
- 全局大盘与单会话上下文可视化界面见 [plugins/context-insights/src/client/ContextInsightsView.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/context-insights/src/client/ContextInsightsView.tsx)。
