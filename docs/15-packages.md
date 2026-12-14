# 包与应用的去向

> 状态：2026-11-27 新写，2026-12-01 跟上产品负责人的一次答复。产品负责人 2026-11-27 给了产品页面的新方向（已定）：Kun 保持现有基础框架和接口，继续负责认证、会话和权限；登录、工作区和管理端等产品页面统一放到匠心重新设计，旧布局和样式可以淘汰；次序是先列清各个包的去向，再修订文档，再用登录页跑通前后端流程。这一篇是第一步里匠心这一半的清单。
>
> 「到了哪一步」一列是事实，按目录里的文件与构建脚本核对过，依据写在同一行。「去向」一列里标「已定」的出自产品负责人的裁定，其余是整理时的提议，没有拍板。Kun 那边的包、已发布的包、文档、示例和站点导航，在 Kun 的仓库里整理，这里只列匠心要接替的几样，见第 2.3 节。
>
> 认证页归属管理端（已定），与管理端合并为同一个前端宿主工程 `apps/console/`（双入口分别输出 `dist/admin/` 与 `dist/auth/`）；全部前端功能插件与认证渠道插件位于 `plugins/`，微信扫码确认小程序位于 `platform/plugins/auth-wechat/miniprogram/`。认证页仍按第 3 节的托管方案独立构建并由身份服务同源托管。

## 1 怎么读

「到了哪一步」分四档：

| 档 | 指什么 |
|---|---|
| 有代码能跑 | 有源码和能执行的脚本或检查，照它的说明能在本机跑起来 |
| 只有骨架 | 有目录与配置，没有能用的功能 |
| 只有文档 | 目录里只有说明 |
| 还没有 | 目录还没有建 |

「去向」分五种：照旧；重新设计（留着这个位置，内容按新的方向重做）；新建；归并（并进别的包或目录）；归档（不再改，留作参考或退掉）。

## 2 清单

同一批目录也列在[平台主页](https://github.com/CavaiLAB/jiangxin/blob/main/README.md)的「现状」和 [AGENTS.md](https://github.com/CavaiLAB/jiangxin/blob/main/AGENTS.md) 的「产品的代码」，三处各管一面：有哪些目录、各放什么，以主页为准；怎么装依赖、跑哪些检查，以 AGENTS.md 为准；到了哪一步、以后往哪去，以这一篇为准。

### 2.1 应用与服务

| 项 | 是什么 | 到了哪一步 | 依据 | 去向 |
|---|---|---|---|---|
| [`apps/web/`](https://github.com/CavaiLAB/jiangxin/blob/main/apps/web/README.md) | Web 端：本机起 Web 端的脚本，放在反向代理后面的配置与验证；`local/` 在本机连已部署的单机版、打开 Web 管理端；`managed/` 是托管工作区过渡实现的实例镜像 | 有代码能跑。本机用假模型起来；`managed/` 的实例调用 Kun 开放的模型 | `start.sh`、`dev.sh` 调发行目录的启动器 `distribution/bin/jx-dsh`；`proxy-test/run.sh` 在 Docker 里做实际转发的验证；`local/` 的配置与 `managed/` 的镜像在 CI 的 `workspace` 工作流里校验、冒烟 | 照旧，留作本机试用与反向代理的验证。按人托管的那部分放进新建的工作区服务（工作区服务归匠心，已定） |
| [`apps/desktop/`](https://github.com/CavaiLAB/jiangxin/blob/main/apps/desktop/README.md) | 桌面端：薄的 Electron 壳，里面跑发行目录里的 DSH | 有代码能跑，原型，没有发布过 | `src/` 下是壳的主进程与页面；`package.json` 里有 `dev`、`test`、`smoke`、`pack:mac`；`tests/` 下有单测 | 照旧。桌面端走薄壳（已定） |
| [`apps/console/`](https://github.com/CavaiLAB/jiangxin/blob/main/apps/console/README.md)（`@jx/console`） | 匠心 Web 前端宿主：单工程双入口，输出管理端（`dist/admin/`，`/admin/`）与认证页（`dist/auth/`，`/login/`） | 有代码能跑：管理端已接登录、模型服务与集成中心；认证页已过单测、CSP/axe 浏览器回归与 Kun 联调 | `admin/` 与 `auth/` 双 Vite 入口、统一 Vitest 与 Playwright 配置、构建校验 `scripts/verify-auth-dist.mjs`、CI `.github/workflows/frontend.yml` | 放本仓库；全部基于 Cordis 宿主与 DSH 视觉规范。Kun 里现有的租户与成员页、平台控制台、旧的应用外壳在这里以页面插件形式重做（已定） |
| [`apps/console/auth/`](https://github.com/CavaiLAB/jiangxin/blob/main/apps/console/auth/README.md)（认证页入口） | 登录、注册、验证码、微信扫码、单点登录落点、工作空间选择、强制改密与首次初始化的流程内核；找回密码还没有 | 有代码能跑：通过 139+ 单测与真实浏览器 CSP/axe 渠道回归 | `src/host.tsx` 静态装载 `platform/plugins/auth-*` 四个渠道插件；`src/lib/` 掌握入口校验、`LoginTicket` 与顶层跳转 | 归入管理端（已定），作为 `apps/console` 第二入口独立构建给身份服务在 `/login/` 同源托管，见第 3 节 |
| [`services/workspace/`](https://github.com/CavaiLAB/jiangxin/blob/main/services/workspace/README.md)（工作区服务） | 工作区服务（C#）：接 Kun 的登录与模型服务，把登录的成员送到自己的 DSH 实例 | 有代码能跑，是过渡的实现，不是定案：按名单把成员送进预先分配的实例，实例是普通容器；接入租户的模型目录和对话接口。托管的 Web 工作区只在企业版、实例跑在 CubeSandbox 里（已定），这一套还没有做 | `Program.cs`、`WorkspaceInstances.cs`；构建时直接引用 Kun 的源码检出，见它的说明；CI 的 `workspace` 工作流对着钉住提交的 Kun 源码发布它 | 照旧放这里。构建时直接引用 Kun 的源码，和「不做跨仓库的源码引用」（已定）不合，是临时做法：它要的几个 Kun 包还没有发版，Kun 发版以后改回装发布的包 |
| [`sandbox/`](https://github.com/CavaiLAB/jiangxin/blob/main/sandbox/desktop/README.md) | jx-sandbox：以 CubeSandbox 的基础镜像为底的单容器 XFCE 桌面，人和 Agent 操作同一个桌面，加一个接管验证页；另有可选的办公镜像 | 已有本机 Docker 运行方式和 CubeSandbox 工作桌面模板 | `sandbox/desktop/` 下的镜像定义与 `run-local.sh`；`verify/` 下的验证页和它的单测；`cube/` 下的私有接入脚本；办公镜像是同一份镜像定义里可选的 `office` 构建目标 | 接进对话与平台授权是规划，见它的说明「规划」 |

### 2.2 包、插件与样板

| 项 | 是什么 | 到了哪一步 | 依据 | 去向 |
|---|---|---|---|---|
| [`packages/ui-kit/`](https://github.com/CavaiLAB/jiangxin/blob/main/packages/ui-kit/README.md)（`@jx/ui-kit`） | 统一界面组件库：在 DSH 原语与 `--dsw-*` 变量之上补齐 shadcn 生成的基础组件与手写组件（`Drawer`、`DataTable`、`Field`、`PasswordInput`、`Notice`、`Spinner`、`Separator`）。源码库，不是插件 | 有代码能跑 | `src/` 统一服务 DSH 插件、管理端与认证页；`tests/` 含 React 18 ref 检查、表格排序选择与 Vitest 渲染测试；旧的 `standalone/` 与 `--jx-*` 变量已移除 | 照旧，作为匠心各处页面共用的组件层。基础组件用 shadcn 加 Tailwind，放这个包（已定）；做成一个插件、各插件共用一份（已定，工作线 9） |
| [`packages/platform/`](https://github.com/CavaiLAB/jiangxin/blob/main/packages/platform/README.md)（`@jx/platform`） | 平台前端契约（`jx.api`、`jx.session`、`jx.pages`、`jx.auth.login`、`jx.auth.setup`、`jx.auth.setupProfiles`、`jx.auth.channels`）与独立浏览器 Cordis 宿主 SDK（兼容 DSH `slots`/`locale`，输出 DSH 主题 + 品牌静态 CSS 与轻量化 DSH 原语出口） | 有代码能跑 | `src/contracts/`、`src/standalone/`、`tests/standalone-host.test.tsx`（原样挂载 `enterprise-workbench` 及登录/初始化插件注册表验收） | 后续阶段补齐 `@jx/platform/dsh` 桥接层，把管理端页面插件原生装进 DSH |
| [`packages/plugin-build/`](https://github.com/CavaiLAB/jiangxin/blob/main/packages/plugin-build/README.md)（`@jx/plugin-build`） | 在 DSH 仓库之外构建 DSH 插件包的构建工具 `jx-dsh-plugin-build`（esbuild + lightningcss + Tailwind CLI） | 有代码能跑 | `src/build-plugin.mjs` 与 `tests/tailwind-build.test.ts` | 照旧 |
| [`plugins/brand-theme/`](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/brand-theme/README.md)（`@jx/brand-theme`） | 品牌包：把 DSH 界面上的名称、标志、主题色和文案换成匠心的，同时导出 `./palette` 供独立宿主生成静态品牌 CSS | 有代码能跑，装在发行目录里 | `src/` 下有宿主与浏览器两半；`pnpm --filter @jx/brand-theme check`；发行目录里有它的 tarball 和生成的补丁 `70-jx-brand-theme.yml` | 照旧，品牌配色统一驱动 DSH 与独立 Web 宿主 |
| [`plugins/desktop-account/`](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/desktop-account/README.md)（`@jx/desktop-account`） | 匠心客户端侧栏底部的账号行：登录的人和工作空间，菜单里退出登录 | 有代码能跑，装在发行目录里；只在客户端里显示，Web 端不注册 | `src/client/` 下浏览器一半（宿主一半只是占位）；`tests/` 下的单测；发行目录里有 tarball 和补丁 `76-jx-desktop-account.yml`；客户端自检 `apps/desktop/tests/steps/login-layer.js` 截图核对 | 新建 |
| [`plugins/enterprise-workbench/`](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/enterprise-workbench/README.md)（`@jx/enterprise-workbench`） | 企业插件的样板：自己的后端接口加一个整页面板，设备台账的数据是假的 | 有代码能跑，作为样板装在发行目录里，同时可原样挂载进独立宿主 | `src/` 下有宿主、浏览器两半和共用的协议；`tests/` 下两组单测；发行目录里有 tarball 和补丁 `80-sample-jx-enterprise-workbench.yml` | 照旧，当写插件的模板。正式发行前从发行目录拿掉 |
| [`examples/hello-plugin/`](https://github.com/CavaiLAB/jiangxin/blob/main/examples/hello-plugin/README.md)（`@jx/hello-plugin`） | 快速上手用的最小 DSH 插件：班次交接，宿主一半两个接口、记录在内存里，浏览器一半一个侧栏入口和整页面板 | 有代码能跑，不进发行目录 | `src/` 下宿主、浏览器两半和共用的协议；`tests/` 下 3 个单测；`pnpm run dev:plugin` 装进本机实例，[快速上手](18-quickstart.md)照着它走 | 照旧，当照着学的起点；`pnpm run new:plugin` 从它复制新插件 |
| [`plugins/mcp-apps/`](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/mcp-apps/README.md)（`@jx/mcp-apps`） | 在 DSH 的对话里显示 MCP 服务带的界面：替配置里的服务向 DSH 登记，界面放进同主机的沙箱代理页，宿主一半把关界面能调的工具，只给界面调用的工具不让模型碰；DSH 的右栏在时另有一个「界面」页签，显示这个会话最近一次带界面的调用（试做） | 有代码能跑，只在本机挂载试用，不进发行目录；隔离只在 Chromium 里实测过 | `src/` 下宿主、浏览器两半和共用的协议；`tests/` 下的单测；`examples/plugins/run-local.sh` 的 mcp-app 阶段用无头 Chromium 端到端检查（右栏页签是其中的 `panel` 一步） | 新建。进不进发行目录、要不要把代理页放到另一个源上、右栏页签留不留，都还没定 |
| [`plugins/dev-tasks/`](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/dev-tasks/README.md)（`@jx/dev-tasks`） | 「开发任务」：侧栏入口加整页看板，读写工作区仓库里 `pm/tasks/` 下的任务文件，任务上有「交给 Agent」；同目录带一个本机连接器（stdio 的 MCP 服务）和技能，按社区通行布局写 | 有代码能跑，只在本机装进 DSH 试用，不进发行目录 | `src/` 下核心库、宿主与浏览器两半、连接器；`tests/` 下的单测与渲染测试；用 `pnpm run dev:plugin` 装进本机实例、插件导入器导入连接器和技能后实测过 | 新建。进不进发行目录、托管实例里怎么给仓库，都还没定 |
| [`examples/plugins/`](https://github.com/CavaiLAB/jiangxin/blob/main/examples/plugins/README.md) | 社区通行布局的两个样板插件（GitHub、Excalidraw），和在本机跑通导入、凭据与界面整条链的脚本；`excalidraw/offline/` 是开源版 Excalidraw 不出网构建的补丁和脚本（上游代码和产物不进仓库）。不是 Cordis 插件，不进 pnpm 工作区 | 有代码能跑，要开源版 Excalidraw 的检出，界面那一段还要无头 Chromium；不出网那一段要先跑它的构建脚本，没构建时跳过 | `run-local.sh` 按阶段检查，`check-local.mjs`、`check-mcp-app.mjs` 是它的检查；`demo-mcp-app.sh` 在浏览器里看图 | 新建，本机试用与自动化验证用 |
| [`platform/plugins/connections/`](https://github.com/CavaiLAB/jiangxin/blob/main/platform/plugins/connections/README.md)（`@jx/connections`） | 成员的连接器账号页与工作空间管理页（平台底座插件） | 页面已用假数据验证 | 账号页、管理页的定向单测与本机预览 | 待与 Kun 账号、管理和用量接口联调 |
| [`platform/plugins/integrations/`](https://github.com/CavaiLAB/jiangxin/blob/main/platform/plugins/integrations/README.md)（`@jx/integrations`） | 匠心工业平台底座的集成中心、应用接入、系统参数与安全策略插件 | 有代码能跑 | `src/` 与 `apps/console/admin/tests/` 单测 | 照旧 |
| [`platform/apps/compute-inference/`](https://github.com/CavaiLAB/jiangxin/blob/main/platform/apps/compute-inference/README.md)（`@jx/compute-inference`）、[`intelligence-center/`](https://github.com/CavaiLAB/jiangxin/blob/main/platform/apps/intelligence-center/README.md)（`@jx/intelligence-center`）、[`ota-market/`](https://github.com/CavaiLAB/jiangxin/blob/main/platform/apps/ota-market/README.md)（`@jx/ota-market`）、[`cluster-observability/`](https://github.com/CavaiLAB/jiangxin/blob/main/platform/apps/cluster-observability/README.md)（`@jx/cluster-observability`） | 匠心工业平台应用中心可插拔 Cordis 应用：算力与推理（含模型服务、试验场、保险库、GPU 节点与推理部署）、智能中心、OTA 软件市场与 K8s 版 K3s 节点可观测中心；默认最低配置不启用，通过应用中心按需安装并在应用内独立授权 | 有代码能跑 | 各自 `application.json`、`src/` 与 `apps/console/admin/tests/` 全量单测 | 照旧；按需与底座组合成匠心模型推理平台、OTA 平台或完整智能体平台 |
| [`platform/plugins/auth-bundle/`](https://github.com/CavaiLAB/jiangxin/blob/main/platform/plugins/auth-bundle/README.md)、[`auth-login/`](https://github.com/CavaiLAB/jiangxin/blob/main/platform/plugins/auth-login/README.md)、[`auth-setup/`](https://github.com/CavaiLAB/jiangxin/blob/main/platform/plugins/auth-setup/README.md)、[`auth-setup-standalone/`](https://github.com/CavaiLAB/jiangxin/blob/main/platform/plugins/auth-setup-standalone/README.md)、[`auth-setup-cluster/`](https://github.com/CavaiLAB/jiangxin/blob/main/platform/plugins/auth-setup-cluster/README.md)、[`auth-password/`](https://github.com/CavaiLAB/jiangxin/blob/main/platform/plugins/auth-password/README.md)、[`auth-email/`](https://github.com/CavaiLAB/jiangxin/blob/main/platform/plugins/auth-email/README.md)、[`auth-sms/`](https://github.com/CavaiLAB/jiangxin/blob/main/platform/plugins/auth-sms/README.md)、[`auth-wechat/`](https://github.com/CavaiLAB/jiangxin/blob/main/platform/plugins/auth-wechat/README.md)（含 [`miniprogram/`](https://github.com/CavaiLAB/jiangxin/blob/main/platform/plugins/auth-wechat/miniprogram/README.md)）、[`auth-sso/`](https://github.com/CavaiLAB/jiangxin/blob/main/platform/plugins/auth-sso/README.md) | 前后端成套的登录与初始化 Cordis 插件簇（纯浏览器）：统一登录界面、首次初始化向导、单机/集群基础设施初始化配置插件，以及账号密码、邮箱（含注册）、手机短信、微信小程序、企业单点登录五个独立渠道插件，由 `@jx/auth-bundle` 按单机版或集群版成套编排 | 有代码能跑 | 同时静态装配于 `apps/console/auth/src/host.tsx` 与 `apps/console/admin/src/host.ts`，通过管理端与认证页全量单测、CSP 校验与 Playwright 渠道回归；`miniprogram/` 独立验证 | 照旧，与 Kun 后端 `kun.bundle.auth-standalone` / `kun.bundle.auth-cluster` 成套演进，继续受认证流程内核的安全边界约束 |
| 以后可能加的四个包：`dsh-compat`、`enterprise-auth`、`enterprise-policy`、`enterprise-audit` | DSH 实例一侧的兼容层、登录对接、工具护栏、审计 | 只有文档 | 只写在文档里，名字和分工是提议 | 照旧作提议。`enterprise-auth` 管的是 DSH 实例一侧，认证页不放进它（提议） |

### 2.3 产品界面

匠心管理端和认证页在 apps/console 中维护。Kun 框架提供身份、授权、会话、模型及工作区接口。停用的页面不随 Kun 交付。

### 2.4 发行、工具与站点

| 项 | 是什么 | 到了哪一步 | 依据 | 去向 |
|---|---|---|---|---|
| [`distribution/`](https://github.com/CavaiLAB/jiangxin/blob/main/distribution/README.md) | 发行目录：钉死版本的 DSH、以 tarball 装入的插件包、按文件名叠加的配置补丁、启动器与启动前检查。Web 端和桌面端共用 | 有代码能跑 | `npm ci --ignore-scripts` 以后 `node bin/jx-preflight.mjs` 能过；`vendor/` 下两个 tarball；`patches/` 下 11 个配置补丁；`scripts/vendor-packages.sh` 重打插件包 | 照旧。检查接进 CI（已定）：`workspace` 工作流在托管实例的镜像里冒烟，经启动器跑一次启动前检查；`contracts` 工作流的版本矩阵核对 DSH 的版本与 Node 的要求各处一致；`distribution` 工作流过启动前检查，核对跟着 DSH 版本走的地方、合成配置的基线，并做设置锁定验证；`vendor` 工作流核对入库的插件包产物与源码对得上；`egress` 工作流跑外联检查。品牌回归还在本机跑 |
| [`patches/`](https://github.com/CavaiLAB/jiangxin/blob/main/patches/README.md) | 对 DSH 源码的补丁，一处一个文件 | 只有骨架：两个样例，没有用于任何构建 | 两个 `.patch` 文件；`apps/desktop/scripts/check-patches.sh` 只检查它们能不能打上 | 照旧。原则上不改 DSH 的源码 |
| [`contracts/`](https://github.com/CavaiLAB/jiangxin/blob/main/contracts/README.md)（`@jx/contracts`） | 从 Kun 发布的契约生成的类型：收进来的契约原件、生成物，以及同步、生成与核对的脚本 | 有代码能跑 | `kun/source.json` 记着契约取自 Kun 的哪个标签与提交，`kun/vendor/` 下是原件，`kun/generated/` 下是生成的类型；`scripts/kun-contracts.mjs` 同步、生成与核对，核对接进了根上的 `pnpm run check` 与 CI 的 `contracts` 工作流 | 照旧。从 Kun 的契约生成类型放这里（提议，已照此实现）：现在收了登录渠道这一份，认证页组请求体和页面用的类型都对着它核对；账号密码登录、选择租户、改密等账号接口进了 Kun 的公开契约以后一并收进来，在那以前它们的类型仍是照身份服务的说明手写的 |
| [`brand/`](https://github.com/CavaiLAB/jiangxin/blob/main/brand/README.md) | 匠心 logo 的原图，不在任何代码许可之内 | 有原图 | `source/` 下五张图 | 照旧。认证页、管理端和品牌包用同一份原图（提议）；认证页已照此实现 |
| [`design/`](https://github.com/CavaiLAB/jiangxin/blob/main/design/README.md) | 界面设计的静态 HTML 样张（客户端外壳、桌面登录流程、界面用色与对比度）与本机预览脚本 | 有样张能在本机打开 | `client-shell/`、`desktop-login/`、`color-spec/` 三套纯静态 HTML 与 `serve.mjs` | 新建，供后续前端实现与评审对照，不进构建与发行产物 |
| [`tools/mock-model/`](https://github.com/CavaiLAB/jiangxin/blob/main/tools/mock-model/README.md) | 本机的假模型服务 | 有代码能跑 | `server.mjs`，只用 Node 自带模块；`test/` 下的单测 | 照旧 |
| [`tools/mock-connector/`](https://github.com/CavaiLAB/jiangxin/blob/main/tools/mock-connector/README.md) | 本机的假连接器：要 Bearer 令牌的最小 MCP 服务，顶替带登录的远程服务；可以挂上一个 MCP 界面夹具，也可以当 OAuth 的受保护资源 | 有代码能跑 | `server.mjs`、`app-fixture.mjs`、`oauth.mjs`，只用 Node 自带模块；`test/` 下的单测 | 新建，本机试用与测试用 |
| [`tools/mcp-runner/`](https://github.com/CavaiLAB/jiangxin/blob/main/tools/mcp-runner/README.md) | 服务器端 MCP 代码包（`npx` / `uvx`）受控隔离沙箱服务：按白名单拉起代码包进程池，把 `stdio` JSON-RPC 转为供 Kun 内部代发的受保护 HTTP 接口 | 有代码能跑 | `server.mjs`、`runner-pool.mjs`、`Dockerfile`，只用 Node 自带模块；`test/` 下的单测 | 新建，供管理端托管 `npx` / `uvx` 代码包 |
| [`tools/mock-oauth/`](https://github.com/CavaiLAB/jiangxin/blob/main/tools/mock-oauth/README.md) | 本机的假授权服务器：预登记客户端的授权码流程，带允许/拒绝页和故障注入；和 OAuth 方式的假连接器一起，当连接器登录的端到端替身 | 有代码能跑 | `server.mjs`、`authorization-server.mjs`、`grants.mjs`、`config.mjs`，只用 Node 自带模块；`test/` 下的单测，和假连接器连起来的整条流程 | 新建，本机测试用。平台替用户走授权、代持令牌是规划，平台一侧还没有对接 |
| [`tools/plugin-import/`](https://github.com/CavaiLAB/jiangxin/blob/main/tools/plugin-import/README.md) | 插件导入器：把社区通行布局的插件转成 DSH 的技能目录和配置补丁（只插入新行），附凭据替身 | 有代码能跑 | `import.mjs`、`lib.mjs`、`put-credential.mjs`；`test/` 下的单测；补丁的结构自检用发行目录里 DSH 的 YAML 解析器 | 新建，本机试用与自动化验证用。平台的社区组件导入器是规划，见[一切皆插件](05-plugin-model.md)第 6 节 |
| [`tools/dev-env/`](https://github.com/CavaiLAB/jiangxin/blob/main/tools/dev-env/README.md) | 本机联调环境：一条命令起真的 Kun（平台宿主带同进程的身份服务与模型组件，加网关）和假模型上游，种好账号、演示工作空间和开放的模型 | 有代码能跑，要 Docker、.NET SDK 10 和 Kun 的源码检出 | `dev-env.sh` 的 `up`、`status`、`down`；桌面端的 `npm run e2e:dev-env` 对着它走登录、模型目录与对话 | 照旧 |
| [`tools/plugin-dev/`](https://github.com/CavaiLAB/jiangxin/blob/main/tools/plugin-dev/README.md) | 写插件用的两个脚本：起装好插件的本机工作区，从示例复制新插件 | 有代码能跑 | `workspace.sh`（`pnpm run dev:plugin`、`dev:plugin:stop`）用 `dsh plugin --profile web add` 装开发中的插件、经启动器起 Web 端；`new-plugin.mjs`（`pnpm run new:plugin`） | 照旧 |
| `tools/check-shell-vars.mjs` | 查 shell 脚本里变量后面紧跟中文或全角标点的写法 | 有代码能跑，CI 的 `checks` 工作流每个 PR 都跑 | 单个脚本，`AGENTS.md` 里写了什么时候跑 | 照旧 |
| `tools/check-coverage.mjs` 与 `tools/coverage-thresholds.json` | 各包单测的覆盖率阈值与它的核对脚本 | 有代码能跑，CI 的 `frontend`、`desktop` 工作流在跑 | 阈值取现状往下取整再减 2，各包的数写在阈值文件里 | 照旧 |
| `tools/check-licenses.mjs` 与 `tools/license-allowlist.json` | 许可白名单与它的核对脚本：查根 pnpm 工作区、`distribution/`、`apps/desktop/` 三棵依赖树里第三方包的许可 | 有代码能跑，CI 的 `licenses` 工作流在依赖有变动时跑 | 进产品的包许可要在白名单里或在哪一族例外里，开发用的只提示；各棵树怎么算进产品写在脚本开头 | 照旧。工作区服务的 NuGet 依赖还没查 |
| [`versions.json`](https://github.com/CavaiLAB/jiangxin/blob/main/versions.json) 与 `tools/check-versions.mjs` | 版本矩阵与它的核对脚本 | 有代码能跑 | 核对接进了根上的 `pnpm run check` 与 CI 的 `contracts` 工作流；说明见[版本矩阵](17-versions.md) | 照旧 |
| [`pm/`](https://github.com/CavaiLAB/jiangxin/blob/main/pm/README.md) | 任务看板：一个任务一个 Markdown 文件，看板页与进度表从任务文件生成，生成物不进 git | 有代码能跑 | `pm/tasks/` 下的任务文件与看板模板 `pm/_template.html`；`python3 tools/pm.py validate` 能过 | 照旧。和 Kun 的任务看板同一种格式；汇总看板还没有建 |
| `tools/pm.py` | 任务看板的命令：校验、生成看板、新建任务、改状态，从 Kun 的同名脚本移过来改的 | 有代码能跑 | 单个脚本，只用 Python 3 标准库；用法见任务看板的说明 | 照旧 |
| [`tests/egress/`](https://github.com/CavaiLAB/jiangxin/blob/main/tests/egress/README.md) | 外联检查：在不通外网的容器网络里看实例想连哪些地址 | 有代码能跑，要 Docker；CI 的 `egress` 工作流在跑 | `run.sh`、`build-images.sh` 与三份镜像定义；`baseline.mjs` 和入库的基线比 | 照旧 |
| [`website/`](https://github.com/CavaiLAB/jiangxin/blob/main/website/README.md) | 官网与开发文档，分别构建、独立发布 | 官网提供首页、插件、使用说明与下载页；开发文档独立保留 | `pnpm build:all`。每个 PR 构建两站并检查隔离。官网由独立托管构建发布，开发文档仍经 `docs-site` 分支 | 官网不引入开发资料；开发文档的大模型入口见[在平台上做开发](11-development.md)第 10 节（提议） |
| `.github/workflows/` | CI | 文档站、前端工作区、Web 端与工作区服务、契约与版本矩阵的检查，任务文件的校验；桌面壳的单测，发行目录的检查与插件包产物的核对，外联检查，依赖的许可白名单，shell 脚本的变量写法，密钥扫描与静态安全扫描 | `docs-site.yml`、`frontend.yml`、`workspace.yml`、`contracts.yml`、`pm.yml`、`desktop.yml`、`distribution.yml`、`vendor.yml`、`egress.yml`、`licenses.yml`、`checks.yml`、`codeql.yml`。其中 `frontend.yml` 在仓库根跑全量的类型检查、单测、覆盖率阈值与构建，连同微信确认小程序测试；`workspace.yml` 校验 Web 端本机入口的配置、发布工作区服务、在托管实例的镜像里冒烟；`contracts.yml` 核对版本矩阵、收进来的契约与生成的类型，并跑全量类型检查；`pm.yml` 在改到任务文件、文档或看板脚本时校验任务文件；其余八个各管什么，见 [AGENTS.md](https://github.com/CavaiLAB/jiangxin/blob/main/AGENTS.md) 里讲 CI 的那一条 | 照旧。产品代码的检查接进 CI（已定），还没接上的几项列在 AGENTS.md 同一条里 |
| [`deploy/`](https://github.com/CavaiLAB/jiangxin/blob/main/deploy/README.md) | 部署与可观测配置清单 | 已提供可观测与节点监控清单 | `deploy/k3s/observability/` Kustomize 清单与 `deploy/standalone/observability/` 按需 Aspire 叠加清单 | 继续在此补齐企业版与单机版共用的完整产品部署清单（已定） |
| `docs/` | 平台的文档 | 有 | 本站 | 照旧 |


## 3 认证页、管理端与工作区各在哪

| | 放在哪 | 状态 |
|---|---|---|
| 管理端 | `apps/console/admin/`（产物 `apps/console/dist/admin/`），内置 `platform/plugins/*` 底座插件，按需通过应用中心挂载 `platform/apps/*` 应用插件 | 已实现最低配置底座（基础权限、集成中心与单机日志）及算力与推理、智能中心、OTA、K3s 可观测插拔装配 |
| 认证页 | `apps/console/auth/`（产物 `apps/console/dist/auth/`），与管理端共用 `platform/plugins/auth-bundle` 登录与初始化插件组合包，由 Kun 身份服务在 `/login/` 同源托管 | 归属管理端，认证与会话由 Kun 负责（已定）。托管方案已在本机联调环境跑通 |
| 微信扫码确认小程序 | `platform/plugins/auth-wechat/miniprogram/`，由微信打开 `pages/confirm/index` 确认登录 | 归属管理端（已定），随部署方的小程序独立发布 |
| Agent 工作区 | 界面是 DSH 自己的客户端（已定），从 `distribution/` 启动；Web 端前面是工作区服务。托管的 Web 工作区只在企业版（已定），单机版只有桌面端 | 工作区服务由匠心维护，C# 实现在 `services/workspace/`，现在是过渡的实现 |

认证页独立构建，由身份服务托管，依据如下。

- **凭据只在身份服务的域名里。** Kun 的认证页规格（草案）写的原则是：密码、验证码、选择租户用的票据只在身份服务同源的页面与 HttpOnly 的 cookie 里流转，不经过别的应用的脚本。所以认证页要和身份服务同源。
- **Kun 现在就能托管别人构建的认证页。** 身份服务有一个配置项指向认证页的构建产物目录，在 `/login` 下同源托管，现有的那一套就是这样装上去的。照现在的代码看，换成匠心构建的产物，不用为此改 Kun 的代码；新页面要守它的托管约定：产物以 `/login/` 为基路径，根上要有 `index.html`，`/login`、`/login/select-tenant`、`/login/connector/{connectorId}` 这些页面路由都回到这个入口。见 Kun [身份服务的说明](https://github.com/CavaiLAB/kun/blob/main/src/Kun.Identity.Server/README.md)。在本机的联调环境里试过：换上匠心的产物，Kun 的代码一行没改；联调宿主把托管目录写死在 Kun 检出里的一个路径上，要把产物放进那里，做法见[认证页的说明](https://github.com/CavaiLAB/jiangxin/blob/main/apps/console/auth/README.md)。
- **返回发起登录的应用。** 管理界面由网关在 `/admin/` 提供。管理端和工作区都可以发起登录，认证页完成身份验证后返回发起方。

三者共用什么（提议，除标了已定的）：

| 共用的 | 怎么用 |
|---|---|
| 基础组件 | DSH 原语（`@deepseek-ai/dsh-client-ui-primitives`）优先，缺失部分统一在 `@jx/ui-kit`（shadcn 加 `jx:` 前缀 Tailwind + CSS Modules + `--dsw-*` 变量）补齐（已定）。不再维护独立的 `@jx/ui-kit/standalone`；管理端、认证页与 DSH 插件共用同一套组件和主题样式表 `@jx/platform/theme.css` |
| 设计规范 | 同一份匠心的设计规范：以 DSH 的视觉变量和组件为底，加匠心的主色（缺省是蓝色，匠心红留作管理端可选的主题色），不另起一套取值（已定）；品牌配色来自 `@jx/brand-theme`，见[设计规范](16-design.md) |
| 品牌 | 同一份 `brand/source/` logo 原图、产品名与 `@jx/brand-theme` 配色表（已定用匠心的名称与 logo）。DSH 里由 `@jx/brand-theme` 插件注入；独立宿主由 `@jx/platform` 从 `@jx/brand-theme/palette` 在构建期生成静态 CSS（满足认证页严格 CSP） |
| 登录状态 | 照 Kun 现有的做法，各自做依赖方：浏览器在身份服务那里登录一次，身份服务的域名上留下单点登录的会话；管理端经 Kun 的网关、工作区服务用 Kun 的登录组件，各自走授权码流程换自己的会话，已经登录过就不用再输一遍。令牌不进浏览器的脚本。哪个页面都不另存一套用户 |

## 4 用登录页跑通前后端：匠心这一侧先要有什么

用登录页跑通前后端流程（已定）。下面是匠心这一侧要先有的东西，是提议；「等不等 Kun」一列写明哪几样要等 Kun，「现在」一列是按这张表做了以后的事实。

| 要先有的 | 是什么 | 等不等 Kun | 现在 |
|---|---|---|---|
| 登录页的设计 | 设计规范里登录页的模板：版式、状态、错误态、深浅色、中英文 | 不等 | 第一版有了，照现在的样子做（已定），定稿随设计稿最后定，见[设计规范](16-design.md)第 3、5.1 节 |
| 认证页的应用 | `apps/console/auth/`：构建、本机预览、单测，产物能被身份服务托管 | 不等 | 有了 |
| 能在 DSH 以外用的基础组件 | 见第 3 节「基础组件」一行 | 不等 | 已统一为 DSH 原语 + `@jx/ui-kit` + `@jx/platform/theme.css` |
| 调哪些接口 | 身份服务的账号接口（在 `/api/identity` 下：取防伪令牌、登录、选择租户、改密、列连接器等）与 OpenID Connect 的协议端点。接口已有，写在身份服务的说明里 | 要等：账号接口还没有进 Kun 的公开契约。进了以后从契约生成类型放 `contracts/` | 照身份服务的说明手写了封装与类型。登录方式、验证码、注册与微信扫码这几个接口已进 Kun 的公开契约，类型从契约生成放在 `contracts/`，手写的对着它在编译期核对；账号接口的契约还没有 |
| 错误怎么显示 | 结构化错误按 Kun 冻结的契约；页面按错误码分支 | 部分要等：认证相关的错误码在 Kun 的认证页规格里还是提案，要先登记 | 页面按错误码出中英文文案；错误码的登记还在等 Kun |
| 本机怎么起 | 构建认证页，起 Kun 的身份服务或本机联调的宿主，让它托管这份产物，再起一个最小的依赖方 | 要等：托管目录怎么配、本机联调的宿主怎么起，要写进 Kun 的使用文档 | 本机能起：把产物放进 Kun 联调宿主托管的目录、让它跳过自己的那一套，见认证页的说明。Kun 的使用文档还没有写 |
| 登录以后到哪 | 已定的是普通用户进工作区、管理员进管理端、入口页兜底。跑通这一步时工作区服务和管理端都还没有，用一个最小的依赖方页面显示当前的人与租户、能登出 | 不等 | 没有另做依赖方页面：用的是 Kun 联调环境里的外壳（经网关），它显示当前的人与租户、能登出 |
| 品牌 | 新页面直接用匠心的名称与 logo | 不等 | 有了 |
| 验收 | 浏览器打开依赖方，跳到匠心的登录页（在身份服务的域名下），账号密码登录；有几个租户时选择租户；回到依赖方，显示当前的人与租户；登出。密码错、限流这些错误态照 Kun 的规则显示；页面里没有 Kun 的包；过一遍自动的无障碍检查 | 不等 | 在本机对 Kun 的联调环境跑过：登录、选择、切换、退出后重新登录、强制改密、密码错与锁定、单点登录都过；限流只在单测里；页面里没有 Kun 的包，构建后自动核对；自动的无障碍检查没有严重问题；Kun 现有的外壳验收换上新页面以后也全过。浏览器流程要真实的身份服务，在本机跑，CI 里只跑类型检查、单测与构建 |

认证页的其余几页排在登录页跑通以后：2026-11-27 的答复里定了先做找回密码与验证码登录，其余随后；和新方向合起来，登录页先跑通，再做这两样，这是整理时的读法，见[路线](13-roadmap.md)第 2.4 节。现在验证码登录做了，找回密码还没有做。

## 5 在哪里

| 主题 | 在哪里 |
|---|---|
| 各端是什么、登录以后到哪 | [产品形态](03-product.md) |
| 匠心、Kun、DSH 各管什么 | [总体架构](04-architecture.md)第 2 节 |
| 登录怎么接、认证页现在怎么托管 | [DSH 与企业级平台的对接](09-dsh-integration.md)第 4 节 |
| 认证页的代码、本机怎么起、怎么验收 | [认证页的说明](https://github.com/CavaiLAB/jiangxin/blob/main/apps/console/auth/README.md) |
| 三步的次序 | [路线](13-roadmap.md)第 2.4 节 |
| 界面怎么设计 | [设计规范](16-design.md) |
| 开发者和 Agent 从哪里找组件、接口与示例 | [在平台上做开发](11-development.md)第 10 节 |
