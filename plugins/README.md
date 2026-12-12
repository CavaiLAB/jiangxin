# plugins：匠心客户端（DSH 工作区）Cordis 插件目录

本目录**专门存放客户端（DSH 桌面端与 Web 智能体工作区）的 Cordis 插件**，与管理端「匠心工业平台」的底座及应用插件目录 [`platform/`](../platform/README.md) 彻底分开。所有客户端界面组件基于 DSH 原语控件（`@deepseek-ai/dsh-client-ui-primitives`）与 `@jx/ui-kit` 实现。

## 客户端插件清单

| 插件目录 | 包名 | 类型 | 注册的能力 / 作用 |
|---|---|---|---|
| [`brand-theme/`](brand-theme/README.md) | `@jx/brand-theme` | DSH 宿主 + 浏览器插件 | 把 DSH 界面里的名称、logo、主题色（缺省蓝色）与文案替换为匠心；导出 `./palette` 供独立宿主构建静态品牌 CSS。装在 `distribution/`（`70-jx-brand-theme.yml`） |
| [`desktop-account/`](desktop-account/README.md) | `@jx/desktop-account` | 浏览器插件（宿主一半只是占位） | 匠心客户端侧栏底部的账号行：登录的人和工作空间，菜单里退出登录；没登录时是「未登录」加「登录」。只在客户端里显示，Web 端什么都不注册。装在 `distribution/`（`76-jx-desktop-account.yml`） |
| [`user-profile/`](user-profile/README.md) | `@jx/user-profile` | DSH 宿主 + 浏览器插件 | 工作区侧栏入口「个人资料」加整页面板：展示头像与资料卡片、累计 Token / 峰值 / 最长任务用时 / 连续天数、平台模型服务额度档位、按日与任务会话聚合的「积分历史」收支流水、精选作品、全年 Token 活动热力图、热门插件、推理/技能洞察及跨会话上下文大盘。装在 `distribution/`（`77-jx-user-profile.yml`） |
| [`context-insights/`](context-insights/README.md) | `@jx/context-insights` | DSH 宿主 + 浏览器插件 | 结合并零外连净化自 `bowenliang123/dsh-context`（`Apache-2.0`）：提供侧栏全局「上下文洞察」面板与单会话顶栏「上下文 / 编队」页签，分析上下文窗口组成、逐请求水位、文件与命令活动及子代理编队树。装在 `distribution/`（`78-jx-context-insights.yml`） |
| [`telemetry-reporter/`](telemetry-reporter/README.md) | `@jx/telemetry-reporter` | DSH 宿主插件 | 基于宿主会话事件与 `'session-telemetry/record'` 脱敏瀑布流，按 L1/L2/L3 隐私分级零公网外联向企业平台模型服务网关上报会话、上下文构成及插件/MCP/技能归因指标，并自动注入 `X-JX-*` 请求关联头。装在 `distribution/`（`79-jx-telemetry-reporter.yml`） |
| [`enterprise-workbench/`](enterprise-workbench/README.md) | `@jx/enterprise-workbench` | DSH 宿主 + 浏览器插件（样板） | 带后端路由与整页面板的设备台账样板（假数据），同时作为独立宿主兼容性验收的样板。作为样板装在 `distribution/`（`80-sample-jx-enterprise-workbench.yml`） |
| [`mcp-apps/`](mcp-apps/README.md) | `@jx/mcp-apps` | DSH 宿主 + 浏览器插件 | 在对话里显示 MCP 服务带的界面（MCP Apps），右栏另有一个显示最近一次界面的「界面」页签（试做）。不进发行目录，本机挂载试用见它的 README |
| [`dev-tasks/`](dev-tasks/README.md) | `@jx/dev-tasks` | DSH 宿主 + 浏览器插件，另带连接器与技能 | 侧栏入口「开发任务」加整页看板：读写工作区仓库里 `pm/tasks/` 下的任务文件，「交给 Agent」开一个带好提示词的新会话。不进发行目录，本机试用见它的 README |

> 管理端（匠心工业平台）的登录渠道、集成中心、算力与推理、智能中心、OTA 软件市场与 K3s 节点可观测插件均已独立归入 [`../platform/`](../platform/README.md)。

## 检查与打包

在仓库根目录统一安装并运行全量检查：

```bash
pnpm install --frozen-lockfile
pnpm run check
```

改了进入发行目录的客户端插件（`brand-theme`、`desktop-account`、`user-profile`、`context-insights`、`telemetry-reporter`、`enterprise-workbench`，包括它们的 README）后，必须在仓库根目录执行：

```bash
bash distribution/scripts/vendor-packages.sh
```

并把 `distribution/vendor/`、`distribution/package.json`、`distribution/package-lock.json` 与生成的 `distribution/patches/70-*.yml` 至 `80-*.yml` 一起提交。
