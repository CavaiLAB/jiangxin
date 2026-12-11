# plugins：Cordis 插件目录

本目录存放匠心前端的全部 **Cordis 插件**。管理端、认证页与 DSH 工作区均基于同一套 Cordis 模型、DSH 原语控件（`@deepseek-ai/dsh-client-ui-primitives`）和 `@jx/ui-kit` 实现，所有页面组件都是原生 React 组件（不经 iframe 嵌套）。

## 插件清单

| 插件目录 | 包名 | 类型 | 注册的能力 / 作用 |
|---|---|---|---|
| [`brand-theme/`](brand-theme/README.md) | `@jx/brand-theme` | DSH 宿主 + 浏览器插件 | 把 DSH 界面里的名称、logo、主题色（缺省蓝色）与文案替换为匠心；导出 `./palette` 供独立宿主构建静态品牌 CSS。装在 `distribution/`（`70-jx-brand-theme.yml`） |
| [`desktop-account/`](desktop-account/README.md) | `@jx/desktop-account` | 浏览器插件（宿主一半只是占位） | 匠心客户端侧栏底部的账号行：登录的人和工作空间，菜单里退出登录；没登录时是「未登录」加「登录」。只在客户端里显示（页面上有客户端预加载给的账号接口时），Web 端什么都不注册。装在 `distribution/`（`76-jx-desktop-account.yml`） |
| [`user-profile/`](user-profile/README.md) | `@jx/user-profile` | DSH 宿主 + 浏览器插件 | 工作区侧栏入口「个人资料」加整页面板：展示头像与资料卡片、累计 Token / 峰值 / 最长任务用时 / 连续天数、平台模型服务额度档位、按日与任务会话聚合的「积分历史」收支流水、精选作品、全年 Token 活动热力图、热门插件、推理/技能洞察及跨会话上下文大盘。装在 `distribution/`（`77-jx-user-profile.yml`） |
| [`context-insights/`](context-insights/README.md) | `@jx/context-insights` | DSH 宿主 + 浏览器插件 | 结合并零外连净化自 `bowenliang123/dsh-context`（`Apache-2.0`）：提供侧栏全局「上下文洞察」面板与单会话顶栏「上下文 / 编队」页签，分析上下文窗口组成、逐请求水位、文件与命令活动及子代理编队树。装在 `distribution/`（`78-jx-context-insights.yml`） |
| [`telemetry-reporter/`](telemetry-reporter/README.md) | `@jx/telemetry-reporter` | DSH 宿主插件 | 基于宿主会话事件与 `'session-telemetry/record'` 脱敏瀑布流，按 L1/L2/L3 隐私分级零公网外联向企业平台模型服务网关上报会话、上下文构成及插件/MCP/技能归因指标，并自动注入 `X-JX-*` 请求关联头。装在 `distribution/`（`79-jx-telemetry-reporter.yml`） |
| [`enterprise-workbench/`](enterprise-workbench/README.md) | `@jx/enterprise-workbench` | DSH 宿主 + 浏览器插件（样板） | 带后端路由与整页面板的设备台账样板（假数据），同时作为独立宿主兼容性验收的样板。作为样板装在 `distribution/`（`80-sample-jx-enterprise-workbench.yml`） |
| [`mcp-apps/`](mcp-apps/README.md) | `@jx/mcp-apps` | DSH 宿主 + 浏览器插件 | 在对话里显示 MCP 服务带的界面（MCP Apps）：替配置里的服务向 DSH 登记，界面放进不透明源里的沙箱代理页、由代理页的内框承载，宿主一半把关界面能调的工具（声明成只给界面的、或者点名放行的才行，调用有成功的结果以前一律不行，放开了子框地址的界面只能显示），只给界面调用的工具不让模型碰；DSH 的右栏在时另有一个「界面」页签，显示这个会话最近一次带界面的调用（试做）。不进发行目录，本机挂载试用见它的 README |
| [`dev-tasks/`](dev-tasks/README.md) | `@jx/dev-tasks` | DSH 宿主 + 浏览器插件，另带连接器与技能 | 侧栏入口「开发任务」加整页看板：读写工作区仓库里 `pm/tasks/` 下的任务文件（认领、改状态、写进度、勾验收、新建），「交给 Agent」开一个带好提示词的新会话；同目录带一个本机连接器（stdio 的 MCP 服务）和技能 `dev-task`，按社区通行布局写，用插件导入器导入。不进发行目录，本机试用见它的 README |
| [`model-services/`](model-services/README.md) | `@jx/model-services` | 管理端页面插件（纯浏览器） | 通过 `ctx['jx.pages']` 注册「模型服务」页面：供应商接入、目录同步、模型能力与积分倍率配置、测试调用、开放与下线 |
| [`inference/`](inference/README.md) | `@jx/inference` | 管理端页面插件 | 算力概览、监控、用量、计算资源和推理服务 |
| [`connections/`](connections/README.md) | `@jx/connections` | 账号与管理页面插件（纯浏览器） | 成员连接、重新授权与断开，工作空间管理员开放、收回与查询合计 |
| [`integrations/`](integrations/README.md) | `@jx/integrations` | 管理端页面插件（纯浏览器） | 通过 `ctx['jx.pages']` 注册「集成中心」页面：云供应商账号、短信与邮件模板、投递场景绑定 |
| [`ota-market/`](ota-market/README.md) | `@jx/ota-market` | 管理端应用插件（纯浏览器） | 通过 `ctx['jx.pages']` 注册「OTA 软件市场」七大原生模块（运行概览、应用与发布、发布包、群组与投放、终端与队列、运维中心、系统与审计），支持嵌入菜单与独立新标签页双模式及网关同源免二次登录调用 |
| [`cluster-observability/`](cluster-observability/README.md) | `@jx/cluster-observability` | 管理端应用插件（纯浏览器） | 通过 `ctx['jx.pages']` 注册「节点与可观测中心」六大原生模块（运行总览、节点与服务器含 Cordon/Uncordon、指标监控、日志中心、全链路追踪、监控配置与探测），按 K3s 集群版与单机 Aspire 形态自动适配，支持双打开模式与部署预置开箱即用 |
| [`auth-password/`](auth-password/README.md) | `@jx/auth-password` | 认证渠道插件（纯浏览器） | 通过 `ctx['jx.auth.channels']` 注册账号密码登录页签，同时导出 `PasswordForm` 供单点登录绑定核验复用 |
| [`auth-code/`](auth-code/README.md) | `@jx/auth-code` | 认证渠道插件（纯浏览器） | 通过 `ctx['jx.auth.channels']` 注册短信登录页签、邮箱验证码登录入口与邮箱注册入口 |
| [`auth-wechat/`](auth-wechat/README.md) | `@jx/auth-wechat` | 认证渠道插件 + 小程序 | 通过 `ctx['jx.auth.channels']` 注册微信小程序扫码登录入口；同目录 [`miniprogram/`](auth-wechat/miniprogram/README.md) 为扫码确认小程序源码 |
| [`auth-sso/`](auth-sso/README.md) | `@jx/auth-sso` | 认证渠道插件（纯浏览器） | 通过 `ctx['jx.auth.channels']` 注册企业单点登录（OIDC/SAML 连接器）内嵌面板；跳转地址校验与顶层导航仍由认证流程内核掌控 |

## 检查与打包

在仓库根目录统一安装并运行全量检查：

```bash
pnpm install --frozen-lockfile
pnpm run check
```

单独检查某个插件，例如：

```bash
pnpm --filter @jx/brand-theme check
pnpm --filter @jx/desktop-account check
pnpm --filter @jx/enterprise-workbench check
pnpm --filter @jx/mcp-apps check
pnpm --filter @jx/dev-tasks check
pnpm --filter @jx/model-services typecheck
```

微信确认小程序独立测试与预览（不进 pnpm 工作区）：

```bash
cd plugins/auth-wechat/miniprogram
node --test tests/*.test.cjs
node prepare.mjs --preview
```

改了进入发行目录的 DSH 插件（`brand-theme`、`desktop-account`、`enterprise-workbench`，包括它们的 README：README 也打进 tarball）后，必须在仓库根目录执行：

```bash
bash distribution/scripts/vendor-packages.sh
```

并把 `distribution/vendor/`、`distribution/package.json`、`distribution/package-lock.json` 与生成的 `distribution/patches/70-*.yml`、`76-*.yml`、`80-*.yml` 一起提交。

## 写插件的约定

新插件随代码一起提交[文档站条目](../docs/plugins/index.md)。写出功能、使用者从哪里进入和如何操作，再链接到实际的实现文件。登记步骤见[文档站维护说明](../website/README.md#插件目录)。

- **从示例起步**：`pnpm run new:plugin -- <名字>` 把 `examples/hello-plugin` 复制成 `plugins/<名字>`，包名、插件 ID 按下一条的规矩改好；`pnpm run dev:plugin -- plugins/<名字>` 装进本机的 DSH 实例看效果。步骤见[快速上手](../docs/18-quickstart.md)。
- **包名与插件 ID**：包名用 `@jx/` 开头，DSH 插件行 ID 用 `jx-` 开头。
- **不改 DSH 源码**：只使用 DSH 公开插件接口、插槽与配置；必须依赖的内部细节逐条记录在 `distribution/docs/touchpoints.md`。
- **界面规范统一**：DSH 自带原语优先（直接从 `@deepseek-ai/dsh-client-ui-primitives` 引入），缺失组件补进 `@jx/ui-kit`，样式一律使用 `--dsw-*` 语义变量。
- **认证渠道安全边界**：`auth-*` 渠道插件在构建期静态装配进 `apps/console` 的认证入口，不允许运行时动态加载；渠道插件不得接触 `LoginTicket` 原文、`returnUrl` 或直接操作顶层导航。
