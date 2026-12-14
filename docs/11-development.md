# 在平台上做开发

> 状态：2026-11-26，2026-11-27 跟上产品负责人对待定事项的答复和产品页面的新方向，2026-12-01、2026-12-02 又各跟上他的一次答复。本文是一张地图：能在哪几层做东西、各从哪开始、现在哪些能用。步骤写在代码旁边的说明和 Kun 的文档里，这里只指路，不抄。「已有」指现在就能照着做；「规划」指还没有实现；产品负责人没有裁定的做法标「提议」，定了先放着的标「延期」。

## 1 先认三样东西

- **匠心**是产品，代码在 [CavaiLAB/jiangxin](https://github.com/CavaiLAB/jiangxin)：Agent 工作区的 Web 端与桌面端、管理端、产品的插件、部署清单。
- **Kun** 是企业级框架，代码在 [CavaiLAB/kun](https://github.com/CavaiLAB/kun)，.NET 10：登录、权限、多租户、数据、事件、审计、模型服务的接口，以插件的形式装配。
- **DSH** 是上游的 Agent 运行时。版本钉死，不改它的源码；我们加的东西只有自己写的插件和叠在它配置上的补丁。

三者各管什么，见[总体架构](04-architecture.md)。

## 2 能在哪几层做东西

| 层 | 做出来的是什么 | 在哪里运行 | 现状 | 看哪一节 |
|---|---|---|---|---|
| DSH 的插件 | Agent 工作区里的入口和页面，可以带自己的后端接口 | 各人的 DSH 实例 | 已有 | 第 3 节 |
| 页面插件 | 只有浏览器一半的 Cordis 插件，使用 `@jx/platform/contracts` 契约与 DSH 规范组件。管理端页面（`model-services`、`integrations`）与认证渠道（`auth-*`）均按此方式编写；后续通过 `@jx/platform/dsh` 原生挂进工作区 | 浏览器（管理端宿主 / 认证宿主 / 规划中的 DSH 桥） | 已有（管理端与认证页）；DSH 桥规划中 | 第 4 节 |
| Kun 的组件 | 平台上的一项能力，或一个插件的后端：数据、命令、事件、权限点 | Kun 的宿主，.NET；用的人写的后端代码上架后以独立容器运行（已定，还没有实现） | 运行时、开发包、命令行已有 | 第 5 节 |
| 用数据描述的应用 | 数据模型、表单、列表、流程、菜单、角色，没有界面代码 | Kun 存储与校验，平台的渲染器画界面 | 做法已定，没有实现 | 第 7 节 |
| 模型服务的适配 | 把一种模型服务接到平台的标准接口上 | Kun 的组件 | 规划 | 第 8 节 |

能力与权限怎么声明不是单独的一层：不管在哪一层做，权限都走 Kun 这一套，见第 6 节。

## 3 DSH 的插件（已有）

**是什么。** 装进 DSH 的一个包，分两半。宿主一半跑在 DSH 的 Node 进程里，可以开自己的后端接口。浏览器一半跑在 DSH 的客户端里，往侧栏加入口、在主区域开页面。两半都是 Cordis 插件。

**从哪开始。** 都在匠心的仓库里，按这个顺序读：

1. [快速上手](18-quickstart.md)：一条命令在本机起装好示例插件的工作区，用的是假模型；改一处看到变化，再从示例复制出自己的插件。只起工作区、不装开发中的插件时，用 [Web 端的说明](https://github.com/CavaiLAB/jiangxin/blob/main/apps/web/README.md)里的「在本机起来」。
2. [packages 的说明](https://github.com/CavaiLAB/jiangxin/blob/main/packages/README.md)与 [plugins 的说明](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/README.md)：共享库和 Cordis 插件目录的分工、根 pnpm 工作区的安装与检查命令。
3. [企业插件样板的说明](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/enterprise-workbench/README.md)里的「照着写一个新插件」。样板本身可以当模板：一个带后端接口和整页面板的插件，数据是假的。
4. [界面包的说明](https://github.com/CavaiLAB/jiangxin/blob/main/packages/ui-kit/README.md)与[插件构建工具的说明](https://github.com/CavaiLAB/jiangxin/blob/main/packages/plugin-build/README.md)：DSH 规范的补齐组件、放进 DSH 弹窗的两条规矩、以及构建脚本 `jx-dsh-plugin-build`。
5. [发行目录的说明](https://github.com/CavaiLAB/jiangxin/blob/main/distribution/README.md)里的「插件包怎么装进来」：做好的 DSH 插件怎么进发行版。

**要知道的几条。**

- 界面上 DSH 自带的控件直接用 DSH 的。DSH 没有的基础组件用 shadcn 加 Tailwind 这一套（已定），放在界面包里，缺哪个补哪个。
- 插件对着发行目录里钉死的那个 DSH 版本写。升级 DSH 时插件要一起核对，见 [DSH 更新之后做什么](10-dsh-upgrade.md)。
- 插件除了加界面和接口，还能挂在 DSH 的别的接缝上：工具执行前后、人工确认、技能、子智能体、主题等。清单见[核对过的 DSH 事实](https://github.com/CavaiLAB/jiangxin/blob/main/distribution/docs/dsh-facts.md)的「可以挂东西的接缝」。
- 本机开发用假模型和自己的状态目录，启动一律经发行目录的启动器。这几条规矩写在匠心的 [AGENTS.md](https://github.com/CavaiLAB/jiangxin/blob/main/AGENTS.md) 里。

**现状。** 品牌包和企业插件样板就是这样做出来的，装在发行目录里；最小的示例插件 `examples/hello-plugin` 也是，它不进发行目录，开发时用 `dsh plugin --profile <名字> add <目录>` 装进本机实例。宿主一半开后端接口，现在能用的只有精确路径的 HTTP 路由这一种写法。界面组件只在网页端核对过，桌面端没有单独试。

## 4 页面插件（管理端与认证页已有；DSH 桥规划中）

**是什么。** 只有浏览器一半的 Cordis 插件，不带宿主 Node 一半。管理端的业务页面与认证页的登录渠道均按此形态放在 `plugins/` 下；组件一律采用 `@deepseek-ai/dsh-client-ui-primitives` + `@jx/ui-kit` + `--dsw-*` 语义变量，页面作为原生 React 组件渲染（不走 iframe）。

**怎么写与怎么挂。** 见[平台 SDK 说明](https://github.com/CavaiLAB/jiangxin/blob/main/packages/platform/README.md)与 [plugins 的说明](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/README.md)：

- **管理端页面插件**（如 `platform/apps/compute-inference`、`platform/plugins/integrations`）：在 Cordis `apply(ctx)` 里注入 `jx.pages` 与领域 API 服务，调用 `ctx['jx.pages'].register({ id, routes, group, label, order, icon, Component })`。管理端宿主（`apps/console/admin/`）通过 `@jx/platform/standalone` 的 `createStandaloneHost` 装配，侧栏导航、面包屑与主内容区完全由注册表驱动，且已同步映射 DSH 同名的 `slots`（`sidebar.panellist` / `main`）。
- **登录、初始化与认证渠道插件**（`platform/plugins/auth-login`、`auth-setup`、`auth-setup-standalone`、`auth-setup-cluster`、`auth-password`、`auth-email`、`auth-sms`、`auth-wechat`、`auth-sso`，由 `auth-bundle` 成套组合）：分别注入 `jx.auth.login`、`jx.auth.setup`、`jx.auth.setupProfiles` 与 `jx.auth.channels`，在构建期同时静态装入 `apps/console/auth/`（`/login/`）与 `apps/console/admin/`（`/admin/`），并与 Kun 后端的 `kun.bundle.auth-standalone` / `kun.bundle.auth-cluster` 成套对应。入口校验、`LoginTicket` 与顶层跳转仍锁定在认证流程内核内，不暴露给渠道插件。
- **原生兼容性验证**：`packages/platform/tests/standalone-host.test.tsx` 已验证 `plugins/enterprise-workbench` 的浏览器一半可一行不改地挂载进独立 Cordis 宿主运行。

**后续规划**：在完成工作区域名调用平台管理接口的身份与权限边界设计后，补齐 `@jx/platform/dsh` 桥接层，把管理端页面插件与「待确认」页面原生挂载进 DSH 客户端，并支持办公与编码两套工作区装配。

管理端在产品里的位置，见[产品形态](03-product.md)。

## 5 Kun 的组件

**是什么。** 组件是一个文件夹加一份清单（`.kun-plugin/plugin.json`）。里面是声明式的内容：权限点、角色、事件、工具描述、配置补丁等；可以带 .NET 代码，也可以一行代码都没有。它是分发与安装的单位。租户、身份、权限、数据、事件、审计这些平台能力，本身也是这样的组件。

Kun 里名字带 `kun` 的地方，比如组件 id 的前缀 `kun.`、清单目录 `.kun-plugin/`、命令行 `kun`，是保留下来的运行期字面，不表示产品名。

**谁的代码能进平台的进程。** 组件有信任等级。只有平台自己的和官方的组件，代码可以装进平台的共享进程；其余来源的代码只能隔离着跑，隔离运行的办法在规格里排在后面的阶段，是规划。没有代码的组件，各个等级都可以发布。规则见[组件模型规格](https://github.com/CavaiLAB/kun/blob/main/docs/prd/specs/component-model.md)的第 11 节。

**从哪开始。** [Kun 开发文档](https://kun.zcclaw.cn/)介绍框架的安装和用法。已有 Web 项目可以从[接入 ASP.NET Core](https://kun.zcclaw.cn/aspnet-core)开始，示例源码与契约文件见下表。

| 要看什么 | 在哪里 |
|---|---|
| 文件夹怎么摆，清单的每个字段，各类声明式内容的文件格式，信任等级 | [组件模型规格](https://github.com/CavaiLAB/kun/blob/main/docs/prd/specs/component-model.md) |
| 一个完整的参考组件：清单、权限点、角色、工具描述、命令、事件、审计 | [客户参考应用](https://github.com/CavaiLAB/kun/blob/main/samples/Kun.Sample.Crm/README.md) |
| 用代码声明组件与能力，再派生清单里的字段 | [组件开发包](https://github.com/CavaiLAB/kun/blob/main/src/Kun.Plugin.Sdk/README.md) |
| 安装、升级、移除、列出组件 | [`kun` 命令行](https://github.com/CavaiLAB/kun/blob/main/packages/kun-cli/README.md) |
| 各类声明式内容的 JSON Schema | [`schemas/v2`](https://github.com/CavaiLAB/kun/blob/main/schemas/v2/README.md) |
| 冻结的契约：错误、服务间令牌、事件信封、能力条目 | [`contracts/v0`](https://github.com/CavaiLAB/kun/blob/main/contracts/v0/README.md) |
| 接登录 | [身份客户端指南](https://github.com/CavaiLAB/kun/blob/v2026.11.24/docs/guides/identity-client.md) |
| 安装框架并运行第一个示例 | [Kun 快速开始](https://kun.zcclaw.cn/getting-started) |
| 构建、测试与代码约定 | Kun 的 [AGENTS.md](https://github.com/CavaiLAB/kun/blob/main/AGENTS.md) |

**现状。** 已有：组件的运行时，清单与声明式内容的校验，命令行的安装、升级、移除、列出；组件开发包，参考组件就是用它写的。规划：目录市场现在只有清单格式与校验，官方市场与目录网站没有做。组件开发入门见 [Kun 组件开发指南](https://kun.zcclaw.cn/components)。

## 6 能力与权限

**能力。** 平台上能被调用的一件事，登记成一项能力。一项能力写明：输入与输出的 Schema、副作用等级、需要的权限点、对不对 Agent 暴露、要不要人确认。字段以 Kun 的[能力条目契约](https://github.com/CavaiLAB/kun/blob/main/contracts/v0/README.md)为准。在 .NET 里把 `[Capability]` 标在请求上，工具描述（`tools/<名字>.json`）由代码派生，见[组件开发包](https://github.com/CavaiLAB/kun/blob/main/src/Kun.Plugin.Sdk/README.md)。

- 能力目录已有。把目录里的能力交给 Agent 当工具用的那条路，是规划。
- 标了要人确认的能力，调用方是 Agent 或带着委托链时，平台自己不执行，先等人点头（已定）。还没有实现：这个标记现在只是登记，平台还不按它拦。

**权限点。** 权限点写成 `<组件 id>:<资源>:<动作>`，例如 `kun.sample.crm:customer:read`。组件在 `metadata/permissions.json` 里声明自己的权限点，在 `metadata/roles.json` 里写默认角色各拿到哪些；.NET 里可以用 `[Permission]` 声明，再派生出前一个文件。例子见[客户参考应用](https://github.com/CavaiLAB/kun/blob/main/samples/Kun.Sample.Crm/README.md)，规则见[权限组件的说明](https://github.com/CavaiLAB/kun/blob/main/src/Kun.Authorization.Rbac/README.md)。

**判权限只问 Kun。** 平台上不论做什么系统，权限都走 Kun 这一套（已定）。系统不自己判权限，只问 Kun，管理端、应用、插件、Agent 一侧的服务都一样（已定）。Kun 现行的做法是权限不进令牌，也不从令牌里的角色推导，每次都问权限引擎。界面可以按当前的人有哪些权限决定显示什么，但这不算判权限：判定在后端的入口上做。

怎么问，看代码跑在哪里：

| 代码跑在哪里 | 怎么接 | 现状 |
|---|---|---|
| Kun 的宿主里，.NET | HTTP 端点写 `.RequireKunPermission(…)`，命令实现 `IPermissionProtectedRequest`，gRPC 方法标 `[RequiresPermission(…)]`。三种入口都在业务代码之前判定，缺了权限引擎就拒绝 | 已有。见 [Kun.Authorization](https://github.com/CavaiLAB/kun/blob/main/src/Kun.Authorization/README.md) 与 [Kun.Authorization.AspNetCore](https://github.com/CavaiLAB/kun/blob/main/src/Kun.Authorization.AspNetCore/README.md) |
| Kun 的宿主以外：管理端、工作区服务、页面插件、DSH 插件的宿主一半 | 远程的授权接口，加客户端包 | 规划。HTTP 上现在只有两个只读的端点：一个列出当前已验证的主体自己持有的权限点；一个发布数据权限的元数据（有哪些数据范围、过滤条件、系统变量），不返回实际的授予。先做哪几种问法、令牌怎么带、多久生效已定，客户端包先出 TypeScript 与 .NET、.NET 的在前，一做出来就公开，发到 nuget.org 与 npmjs（已定），见[总体架构](04-architecture.md)第 2.1 节。端点与字段的形状以 Kun 的契约草案为准，是提议 |

还没有的（规划）：

- 数据权限与字段权限，即按部门、按人过滤数据。端口已有，求值还没有，现在一律拒绝。
- Agent 主体与委托。还没有启用，带委托的请求现在被拒绝。

## 7 用数据描述的应用（做法已定，没有实现）

**是什么。** 一个应用整个用数据描述出来：数据模型、表单、列表、流程、菜单、角色。没有界面代码，界面由平台的渲染器用平台的组件画出来。它也是一个 Kun 的组件，里面全是声明式的内容。

**已定的。** Agent 生成的应用，界面只能是数据描述；生成的代码不当页面插件装。编程场景里人主导写的代码插件另走一路，过审核、签名、定好信任等级以后可以上架，可以带界面代码，见[一切皆插件](05-plugin-model.md)第 7.2 节；编程场景里 Agent 替人写的代码插件算哪一路，没有定。

Kun 现行规格里另有两条规则：Agent 生成的组件和人写的组件过同一个校验器；Agent 生成的组件需要自己的逻辑时，只能写成沙箱里的函数。校验器已有，函数的沙箱还没有做。

**从哪开始。** 现在能读的是设计，还没有可以照着做的步骤：

- 格式放在哪：Kun 的[组件模型规格](https://github.com/CavaiLAB/kun/blob/main/docs/prd/specs/component-model.md)。组件文件夹里的 `forms/`、`lists/`、`flows/`、`pages/` 留给这几类内容，文件格式还没有定。
- 设计：Kun 需求文档的[第 8 章](https://github.com/CavaiLAB/kun/blob/main/docs/prd/08-s2-lowcode.md)，以及[第 10 章](https://github.com/CavaiLAB/kun/blob/main/docs/prd/10-s4-agent.md)的第 10.4 节。
- 已有的契约：字段类型与过滤条件，见[数据契约 v1](https://github.com/CavaiLAB/kun/blob/main/contracts/data/v1/README.md)。

**现状。** 规划。按数据描述读写业务记录的后端、表单与列表的渲染器、流程、发布的审批与记录，都没有实现。先后已定：先做确认卡的最小一圈，再做生成应用的最小一圈。分工已定：界面与渲染器归匠心，按数据描述读写业务记录的后端、流程、等人输入归 Kun。

## 8 接模型服务（规划）

**已定的。** 模型服务由 Kun 提供。部署分两种形态，一种是带模型推理服务的集群，一种不带，通过 API 直接接第三方的模型服务；要有标准的接口对接后面的模型推理服务，只提供一套，两种形态都接在这一套接口上；尽量用插件的形式实现（已定）。

- 整个平台只有一个 Kun 模型服务，各种部署、各个端和应用都走同一套入口；增加上游、模型或服务的副本，都不另设面向用户的入口（已定）。
- 模型由平台管理员统一配。做应用的人和应用都不能自带上游的密钥、自填地址或改路由；发给应用的凭据是长期的密钥，只用于调用平台（已定）。
- 调用方第一版能用 OpenAI 兼容的对话、嵌入与模型列表，下一项优先加重排（已定）。
- 平台不装 Higress，模型请求由平台自己的模型入口转发（已定）。推理服务用 GPUStack，适配由 Kun 维护（已定）。
- 额度的单位用积分，应用单独一桶；规则见[总体架构](04-architecture.md)第 2.2 节（已定）。

**提议的**（没有裁定）：接口分三个面。

| 面 | 给谁用 | 是什么 |
|---|---|---|
| 调用面 | 应用、Agent、DSH 的实例 | OpenAI 兼容的接口。调用方只认平台的地址和平台发的凭据，用逻辑上的模型名，不知道后面是哪一种模型服务 |
| 接入面 | 要接一种模型服务的人 | 一个适配，做成 Kun 的组件：有哪些模型，各自能做什么，是否健康，怎么调。换一种推理服务，就是再写一个适配 |
| 管理面 | 管理端 | 模型目录、凭据、额度与限流、计量 |

照这个提议，做应用的人只面向调用面；要接一种新的模型服务的人只写接入面的适配；两种形态的差别落在装哪个适配上。

**现状。** Kun 的模型组件已有上游登记、模型开放范围（只有租户一级）、租户的模型目录与 OpenAI 兼容的对话转发，见 [`plugins/kun.model-gateway`](https://github.com/CavaiLAB/kun/blob/main/plugins/kun.model-gateway/README.md)；入口现在跑在平台进程里，调用面拆成独立的服务已定、还没有做，见[总体架构](04-architecture.md)第 2.2 节。接入面的适配接口还没有。设计的写法在 Kun 的 ADR-024 与[契约草案](https://github.com/CavaiLAB/kun/blob/main/docs/prd/specs/model-service-interface.md)，草案是提议；此前照 Higress 写的设计在 ADR-015（已标部分取代）与需求文档第 7 章的第 7.16 节、[第 10 章](https://github.com/CavaiLAB/kun/blob/main/docs/prd/10-s4-agent.md)的第 10.5 节；和本节已定的内容有出入时，以本节为准。匠心这边，DSH 的实例现在用一个环境变量指向一个 OpenAI 兼容的地址，本机默认指[假模型](https://github.com/CavaiLAB/jiangxin/blob/main/tools/mock-model/README.md)。以后怎么指到平台，见 [DSH 与企业级平台的对接](09-dsh-integration.md)。

## 9 动手之前

- 两个仓库各有一份入口说明，人和编码代理用同一份，先读：匠心的 [AGENTS.md](https://github.com/CavaiLAB/jiangxin/blob/main/AGENTS.md)，Kun 的 [AGENTS.md](https://github.com/CavaiLAB/kun/blob/main/AGENTS.md)。
- 改动走分支和 PR，见[协作约定](14-governance.md)。
- 匠心的 CI 有十二个工作流：`docs-site` 在每个 PR 上构建文档站；`frontend` 对前端工作区（管理端与认证页、共享库、插件、示例）跑类型检查、单测、覆盖率阈值与构建，连同微信确认小程序的测试；`workspace` 在改到 Web 端、工作区服务或发行目录的 PR 上，校验 Web 端本机入口的配置、发布工作区服务、在托管实例的镜像里冒烟；`contracts` 核对版本矩阵和从 Kun 的契约生成的类型；`pm` 校验任务文件；`desktop` 跑桌面壳的单测；`distribution` 核对跟着 DSH 版本走的地方、合成配置与设置锁定的基线；`vendor` 核对发行目录里入库的插件包产物；`egress` 跑外联检查；`licenses` 在依赖有变动时查许可白名单；`checks` 在每个 PR 上查 shell 脚本的变量写法、扫全仓库的密钥；`codeql` 做静态安全扫描。还在本机跑的几项，命令见 [AGENTS.md](https://github.com/CavaiLAB/jiangxin/blob/main/AGENTS.md) 的「产品的代码」。Kun 的检查在 CI 里。对着哪些标准、有哪些检查、还缺什么，见[遵循的标准](12-standards.md)。
- 名字与术语见[术语表](glossary.md)。

## 10 找组件、接口与示例的入口

已定（2026-11-27）：前后端都要有面向开发者和 Agent 的文档、MCP 和 CLI 入口，让人能找到匠心组件、Kun 接口和可运行的示例。

已定（2026-12-02）：现在加这些入口，是为了以后照平台的样式风格创建插件。平台面向办公和编程两个场景，见[一切皆插件](05-plugin-model.md)第 7.2 节。下面一句是整理时的读法：这些入口两个场景的插件都要照顾到，既有界面基础组件、页面和带后端的插件，也有连接器和技能。

### 10.1 现在有什么

这一张表是事实，按两个仓库里的文件核对过。Kun 那一列只列匠心要指过去的几样，Kun 自己的入口在 Kun 的仓库里整理。

| 入口 | 匠心 | Kun |
|---|---|---|
| 给人读的文档站 | 有。`website/` 用 Rspress 构建本仓库的文档，CI 在每个 PR 上构建 | 有站点项目；域名已定，公网入口、证书和站点内容验收以后才切链接（已定），见第 5 节 |
| 给大模型的入口（`llms.txt`） | 没有。文档站的配置里没有开 | 站点构建时生成 `llms.txt` 与 `llms-full.txt`。网站给大模型的入口先不接进 DSH，等 Web 端的工作区服务（已定） |
| 给编码代理的入口说明 | 有，[AGENTS.md](https://github.com/CavaiLAB/jiangxin/blob/main/AGENTS.md) | 有，[AGENTS.md](https://github.com/CavaiLAB/kun/blob/main/AGENTS.md) |
| 命令行 | 只有开发用的脚本：启动器 `distribution/bin/jx-dsh`、启动前检查 `jx-preflight.mjs`、插件构建脚本 `jx-dsh-plugin-build`、本机试用的 `apps/web/dev.sh`、写插件用的 `pnpm run dev:plugin` 与 `pnpm run new:plugin`（`tools/plugin-dev/`）、本机联调环境 `tools/dev-env/dev-env.sh`。没有查组件、查接口的命令 | `kun` 命令行：安装、升级、移除、列出组件，打印配置树，见第 5 节 |
| MCP 服务 | 没有 | 没有给开发者查文档或接口的 MCP 服务。MCP 在 Kun 里是组件的一种表面，Agent 调平台能力的 MCP 路由是规划 |
| 组件清单或目录 | 只有[界面包的说明](https://github.com/CavaiLAB/jiangxin/blob/main/packages/ui-kit/README.md)里列的组件和用法，没有可查的清单文件，也没有组件目录的页面 | 声明式内容的 JSON Schema、冻结的契约已有；目录市场只有清单格式与校验，目录网站没有做 |
| 可运行的示例 | 最小的示例插件 `examples/hello-plugin`，`pnpm run dev:plugin` 一条命令在本机看到，步骤见[快速上手](18-quickstart.md)；企业插件样板，数据是假的；`apps/web/dev.sh` 用假模型在本机起工作区；认证页 `apps/console/auth/`：匠心的页面接 Kun 的账号接口，对着 Kun 的本机联调环境照说明能起来，带浏览器流程的验收；[本机联调环境](https://github.com/CavaiLAB/jiangxin/blob/main/tools/dev-env/README.md)在本机起真的 Kun（身份服务、网关、模型组件）和假模型，桌面端的 `npm run e2e:dev-env` 对着它把登录、模型目录和对话走一遍 | [客户参考应用](https://github.com/CavaiLAB/kun/blob/main/samples/Kun.Sample.Crm/README.md) |

缺得最明显的是两样：匠心没有给大模型的入口；两边都没有给开发者和 Agent 用的 MCP 服务。从匠心的页面接到 Kun 接口、能在本机跑起来的示例，现在有了第一个，就是认证页。

### 10.2 缺什么，建议放在哪

先做哪几样已定，见表后；每一样做成什么样、放在哪，是提议：

| 缺的 | 建议 | 放在哪 |
|---|---|---|
| 匠心的给大模型的入口 | 文档站开 Rspress 自带的给大模型的输出，生成 `llms.txt` 与 `llms-full.txt`，开头写明从哪里读起，并指向 Kun 的那一份 | `website/` |
| 匠心的组件目录 | 从 `@jx/ui-kit` 生成一份组件清单：名字、用途、属性、例子、对应设计规范的哪一节。人看站点上的页面，Agent 和编码代理读同一份数据。生成应用的第二条线里要的「给 Agent 看的组件目录」用同一份，不另做 | `packages/ui-kit/` 产出，文档站展示 |
| 设计规范 | 已有底稿，见[设计规范](16-design.md)；定稿以后组件目录的每一项挂到规范的对应一节 | `docs/` |
| 给 AI 设计工具读的视觉规范 | 照 design.md 的通行格式，从 DSH 的视觉变量与设计规范生成一份 `design.md`，放在文档站根目录；规范定稿以前标草稿 | `docs/` 出，文档站发布 |
| 给 Agent 的入口页 | 文档站加一页「给 Agent」：一段可以复制给编码代理的提示词，指向 `llms.txt`、`design.md`、技能文件和 MCP 服务；每页可以复制成 Markdown | `website/` |
| 插件样板 | 每类插件一份样板：基础组件、页面插件、DSH 的插件、带后端的插件、连接器、技能；配一条自动检查，查清单、查只用平台的视觉变量 | 随各自的说明放 |
| MCP 服务 | 一个只读的 MCP 服务，给编码代理和 Agent 查匠心的组件、设计规范、插件样板和示例；Kun 的接口与示例由 Kun 的那一半出，两边互相指向。和命令行做成同一个包，用 `jx mcp` 启动 | 匠心这一半放 `tools/` 下单独一个目录 |
| 命令行 | 一个 `jx` 命令：在本机起工作区与假模型、照样板新建各类插件、查组件、取 `design.md`、查 DSH 版本与补丁是否对得上。Kun 一侧照旧用 `kun` | `tools/` 下单独一个目录，与 MCP 服务同一个包 |
| 可运行的示例 | 登录页跑通前后端以后，把它整理成第一个从匠心页面到 Kun 接口的示例，本机照说明能起来。提议，已照此实现：认证页的说明里写了本机怎么接 Kun 的联调环境、怎么跑验收 | 随认证页放，见[认证页的说明](https://github.com/CavaiLAB/jiangxin/blob/main/apps/console/auth/README.md)与[包与应用的去向](15-packages.md)第 4 节 |

先做哪几样（已定）：先给匠心的文档站开给大模型的入口；把登录页写成第一个从匠心页面到 Kun 接口的可运行示例；再做组件目录；然后做只读的 MCP 服务与 `jx` 命令行。现在第一样还没有做；第二样有了一部分，认证页的说明里写了本机怎么接 Kun 的联调环境、怎么跑验收；后两样还没有。组件目录和生成应用要的组件目录合成一份，是提议。

表里「给 AI 设计工具读的视觉规范」「给 Agent 的入口页」「插件样板」三行，以及 MCP 服务和命令行做成同一个包，是 2026-12-02 加的提议，参照 Ant Design 给 Agent 的那一组做法（入口页、`design.md`、`llms.txt`、MCP 服务、命令行）；排在上面先后里的哪一步，没有定。

## 11 待定

| 事项 | 现在的情况 |
|---|---|
| 「待确认」以外的页面是不是也两边装同一份，两边的适配怎么写，页面的数据走哪条路 | 延期，要先有设计，先做出适配的样板。提议见第 4 节 |
| 编程场景里 Agent 替人写的代码插件算哪一路；单机版里代码插件在哪开发调试；托管实例不能自己装插件和在那里开发调试怎么并存；用的人做的插件给哪一级信任等级 | 没有定，见[一切皆插件](05-plugin-model.md)第 7.2 节与第 9 节 |
