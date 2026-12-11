# 个人资料

## 功能介绍

`@jx/user-profile` 随发行目录默认启用，在工作区左侧栏提供「个人资料」整页面板，无需用户手动安装或配置。页面汇总展示：

- 头像、显示名称、账号标识，以及顶栏的编辑资料、可见性切换（私有 / 团队内可见 / 公开展示）与复制分享摘要卡片。
- 五项核心统计指标：累计 Token 数、Token 使用峰值、最长任务用时、最长连续天数与当前连续天数。
- 接入平台模型服务网关时，展示当前生效的额度档位、周期内 Token 与积分使用进度及附加加油包余量。
- 积分历史（Credits Ledger）：按自然日分组（如今天、周日、11月20日）聚合展示每次智能体任务会话的净扣减积分与档位配额、周期重置或加油包发放的正向积分变动，支持点击会话条目联动下钻查看完整上下文与工具执行轨迹。
- 精选作品区：自动扫描工作区中的前端应用项目，支持挑选展示到个人资料或添加外部作品地址。
- 1 至 12 月全年 Token 活动热力图（支持切换「每天 / 每周 / 累计总量」三种视图）、热门插件排行，以及快速模式占比、最常用推理强度、已探索技能数与使用技能总数的洞察摘要。
- 整合全局「上下文洞察」大盘：支持按今天、近 7 天、近 30 天或近 90 天切换查看本机计费 Token、缓存命中率、会话轮次与工具执行次数，展示汇总上下文窗口组成比例条、技能/工具/命令调用排行，以及可点击下钻查看单会话水位时间线、文件读写与子代理编队树的最近会话卡片。

## 如何使用

启动工作区后，点击左侧栏的「个人资料」图标即可打开面板：

1. 点击右上角「编辑」可自定义头像配色、显示名称与账号标识；点击可见性按钮可在「私有」「团队内可见」「公开展示」之间切换；点击「分享」可将个人统计摘要复制到剪贴板。
2. 当工作区包含可展示的网站项目时，精选作品区会提示可展示的网站数量，点击「添加到个人资料」即可勾选加入或填写自定义作品。
3. 在「Token 活动」右上角切换「每天」「每周」或「累计总量」，将鼠标悬停在圆点上可查看对应日期或周的 Token 用量与请求次数。

## 代码位置

- 宿主插件入口与配置定义见 [plugins/user-profile/src/index.ts](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/user-profile/src/index.ts)。
- 本地会话统计聚合、工作区网站发现与平台权威账本合并见 [plugins/user-profile/src/host/aggregator.ts](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/user-profile/src/host/aggregator.ts)。
- 浏览器侧栏与主面板插槽注册见 [plugins/user-profile/src/client/index.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/user-profile/src/client/index.tsx)。
- 个人资料整页面板与全年热力图界面见 [plugins/user-profile/src/client/ProfilePage.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/user-profile/src/client/ProfilePage.tsx)。
