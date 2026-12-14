# 匠心工业智能体平台

匠心工业智能体平台是面向工业企业办公协同与应用建设的企业级 AI 原生平台。

平台以自然语言交互为入口，融合智能体执行、身份权限、数据服务和业务工具，通过任务处理、人工确认与持续反馈，逐步推动业务需求向可运行、可维护的应用转化，构建可管理、可扩展、可追溯的工作环境。

- **匠心智伴**：企业 AI 工作伙伴，面向任务办理、资料处理和业务协作。
- **匠心智搭**：面向自然语言驱动的业务应用构建、验证与维护。

平台面向工业企业，主要呈现办公协同与智能搭建两条主线。平台做什么、设计理念与工业业务背景，见[平台做什么与设计理念](docs/01-vision.md)与[工业智能制造](docs/02-industrial-forms.md)。

文档里标「已定」的是已经裁定的事，标「提议」「待定」的还没有拍板；说现状时，「已有」指已经实现，「规划」指还没有实现。另外几种标法见[平台做什么与设计理念](docs/01-vision.md)开头。

## 各部分管什么

| 部分 | 是什么 | 在哪里 |
|---|---|---|
| 匠心 | 产品：Agent 工作区的 Web 端与桌面端、管理端、产品的插件、部署清单 | 本仓库 |
| Kun | 企业级框架，.NET 10：登录、权限、多租户、数据、事件、审计、模型服务的接口，以插件的形式装配 | [CavaiLAB/kun](https://github.com/CavaiLAB/kun)；使用文档见 [Kun 开发文档](https://kun.zcclaw.cn/) |
| DSH | 上游的 Agent 运行时，界面外壳也用它自己的客户端。我们钉死版本，不改它的源码 | 以 npm 包装进本仓库的发行目录 |

- 人用平台，入口是 Agent 工作区；管理端是另一块，给很多人用，不需要 DSH 实例。见[产品形态](docs/03-product.md)。
- 平台上不论做什么系统，权限都走 Kun 这一套；模型服务由 Kun 提供，留一套标准的接口，整个平台只有这一个模型服务。见[总体架构](docs/04-architecture.md)。
- 部署先交付企业版与单机版两套，都由 Web 管理端管理；两套各是什么样，见[总体架构](docs/04-architecture.md)第 5 节。
- 产品页面放在哪个目录、界面照什么规范，见[包与应用的去向](docs/15-packages.md)与[设计规范](docs/16-design.md)。

## 快速开始

第一次上手、要在平台上写插件，照[快速上手](docs/18-quickstart.md)从头走一遍：装依赖，起装好示例插件的本机工作区，再从示例做出自己的插件。

### 环境

- Node ≥ 24.9。仓库根的 `.node-version` 写的是 24，CI 也用 24。
- pnpm 用根 `package.json` 里 `packageManager` 写的版本（现在是 11.5.3）。`website/` 是单独的 pnpm 工作区，用它自己 `package.json` 里写的版本。
- 各处钉的版本汇总在[版本矩阵](docs/17-versions.md)里。
- 发行目录和桌面壳用 npm，随 Node 带。
- 外联检查、反向代理验证、`apps/web/local/` 和 `sandbox/` 要 Docker；桌面壳要 macOS、Apple 芯片。

### 装依赖、跑全量检查

在仓库根：

```bash
pnpm install --frozen-lockfile
pnpm run check
```

`check` 先核对版本矩阵，再跑前端工作区（`apps/console`、`platform/*/*`、`packages/*`、`plugins/*`、`examples/*`、`contracts`）全部包的类型检查、单测与构建。提 PR 前还要跑哪些，见 [CONTRIBUTING.md](CONTRIBUTING.md)。

### 起来看看

**本机起 Web 端工作区。** 用假模型，不需要任何密钥；发行目录装完约 1.3 GB。在仓库根：

```bash
(cd distribution && npm ci --ignore-scripts)
apps/web/dev.sh
```

打开终端里打印的带令牌的地址。见 [Web 端的说明](apps/web/README.md#1-在本机起来)。

**写插件。** 发行目录装好以后，起一个装好示例插件的本机工作区，再从示例复制出自己的插件。在仓库根：

```bash
pnpm run dev:plugin
pnpm run new:plugin -- <名字>
```

步骤见[快速上手](docs/18-quickstart.md)，脚本见[插件开发脚本的说明](tools/plugin-dev/README.md)。

**桌面端开发启动。** 第一次先照[桌面壳的说明](apps/desktop/README.md#第一次准备)装好依赖和随包的发行目录，之后：

```bash
cd apps/desktop && npm run dev
```

**管理端与认证页的开发服务器。** 两个各占一个终端，在仓库根：

```bash
pnpm --filter @jx/console dev:admin
pnpm --filter @jx/console dev:auth
```

认证页在 `http://127.0.0.1:5179/login/`，接口代理到本机的身份服务，见[认证页的说明](apps/console/auth/README.md#本机预览)。管理端的开发服务器没有配接口代理；要连真实的 Kun，构建以后用 Compose 预览，见[管理端的说明](apps/console/README.md#构建与托管)。

## 现状

本仓库里现在有的东西都在仓库根下，都还没有发布过；合入以后有什么变化，记在 [CHANGELOG.md](CHANGELOG.md)。各目录怎么用，看它自己的 README。

| 目录 | 放什么 | 状态 |
|---|---|---|
| [`distribution/`](distribution/README.md) | 发行目录：钉死版本的 DSH（`0.2.2-rc.5`）、以 tarball 装入的插件包（品牌包、企业插件样板）、按文件名叠加的配置补丁、启动器和启动前检查。Web 端和桌面端共用 | 已有 |
| [`apps/web/`](apps/web/README.md) | Web 端：本机起 Web 端的脚本，放在反向代理后面的配置与验证；[`local/`](apps/web/local/README.md) 在本机连已部署的单机版、打开 Web 管理端；`managed/` 是托管工作区过渡实现的实例镜像 | 已有；`managed/` 是过渡的实现 |
| [`services/workspace/`](services/workspace/README.md) | 工作区服务（C#）：接 Kun 的登录与模型服务，把登录的成员送到自己的 DSH 实例 | 过渡：按名单把成员路由到预先配置的普通容器实例，不是定案。托管的 Web 工作区只在企业版，实例跑在 CubeSandbox 里，这一套还没有做 |
| [`apps/desktop/`](apps/desktop/README.md) | 桌面端：薄的 Electron 壳，里面跑发行目录里的 DSH | 原型 |
| [`apps/console/`](apps/console/README.md) | 匠心工业平台 Web 底座宿主（`@jx/console`）：单工程双入口，输出管理端最低配置底座（`/admin/`：控制台、应用中心、集成中心、系统管理与单机版日志）与[认证页](apps/console/auth/README.md)（`/login/`，由 Kun 身份服务同源托管）。全部基于 Cordis 插件装配 | 已有：最低配置底座完备，上层应用通过应用中心按需插拔 |
| [`platform/`](platform/README.md) | 匠心工业平台（管理端）插件与应用目录（与客户端 `plugins/` 分离）：`platform/plugins/*` 存放底座插件（登录与初始化组合包 `auth-bundle`、登录界面 `auth-login`、初始化向导 `auth-setup`、单机与集群初始化 `auth-setup-standalone` / `auth-setup-cluster`、五个独立登录渠道 `auth-password` / `auth-email` / `auth-sms` / `auth-wechat` 含 [`miniprogram/`](platform/plugins/auth-wechat/miniprogram/README.md) / `auth-sso`，以及 `integrations`、`connections`）；`platform/apps/*` 存放通过应用中心按需启用、各自独立授权的 Cordis 应用（算力与推理 `compute-inference`、智能中心 `intelligence-center`、OTA 软件市场 `ota-market`、K8s 版 `cluster-observability`） | 已有 |
| [`packages/`](packages/README.md) | 共享库（不是插件）：`@jx/ui-kit`（DSH 规范补齐组件库）、`@jx/platform`（平台契约与独立 Cordis 宿主 SDK）、`@jx/console-workbench`（管理端与插拔应用共用工作台控件库）、`@jx/plugin-build`（DSH 插件构建脚本） | 已有 |
| [`plugins/`](plugins/README.md) | 客户端（DSH 工作区）Cordis 插件：品牌包 `brand-theme`、桌面账号行 `desktop-account`、个人资料 `user-profile`、上下文洞察 `context-insights`、遥测上报 `telemetry-reporter`、企业插件样板 `enterprise-workbench`，以及在对话里显示 MCP 服务界面的 [`mcp-apps`](plugins/mcp-apps/README.md) 与开发任务看板 `dev-tasks` | 已有；`enterprise-workbench` 是样板 |
| [`examples/`](examples/hello-plugin/README.md) | 照着学的示例，不进发行目录：最小的 DSH 插件 `@jx/hello-plugin`（班次交接，自己的后端接口加一个整页面板，数据在内存里）；[`examples/plugins/`](examples/plugins/README.md) 下是社区通行布局的两个样板插件（GitHub、Excalidraw）和在本机跑通导入、凭据与界面整条链的脚本，Excalidraw 另有不出网构建的补丁和脚本 | 已有 |
| [`sandbox/`](sandbox/desktop/README.md) | jx-sandbox：以 CubeSandbox 的基础镜像为底的单容器 XFCE 桌面，人和 Agent 操作同一个桌面，加一个接管验证页；另有可选的办公镜像（LibreOffice 与 PDF 工具） | 已有，只在本机用 Docker 验证；接进对话与平台授权、在 CubeSandbox 上建模板是规划 |
| [`tests/egress/`](tests/egress/README.md) | 外联检查：在不通外网的容器网络里看实例想连哪些地址 | 已有；CI 的 `egress` 工作流在改到发行目录的启动器、补丁、依赖或它本身时跑，和入库的基线比 |
| [`tools/mock-model/`](tools/mock-model/README.md) | 本机的假模型服务，本机试用和测试不需要真的模型与密钥 | 已有 |
| [`tools/mock-connector/`](tools/mock-connector/README.md) | 本机的假连接器：要 Bearer 令牌的最小 MCP 服务，顶替带登录的远程服务，数据是假的；可以挂上一个 MCP 界面夹具，也可以当 OAuth 的受保护资源 | 已有 |
| [`tools/mcp-runner/`](tools/mcp-runner/README.md) | 服务器端 MCP 代码包（`npx` / `uvx`）受控隔离沙箱服务：在非特权进程池中按需唤醒或热备托管代码包，把标准输入输出 JSON-RPC 转为供 Kun 网关内部代发的 HTTP 接口 | 已有 |
| [`tools/mock-oauth/`](tools/mock-oauth/README.md) | 本机的假授权服务器：预登记客户端的授权码流程，带允许/拒绝页和故障注入；和 OAuth 方式的假连接器一起，当连接器登录的端到端替身 | 已有，本机测试用；平台替用户授权、代持令牌是规划 |
| [`tools/plugin-import/`](tools/plugin-import/README.md) | 插件导入器：把社区通行布局的插件转成 DSH 的技能目录和配置补丁，附凭据替身 | 已有，本机试用和自动化验证用；平台的社区组件导入是规划 |
| [`tools/dev-env/`](tools/dev-env/README.md) | 本机开发：在仓库根用 `pnpm dev` 启动 Aspire 17、Kun 和管理端，另一个终端用 `pnpm dev:desktop` 启动桌面端 | 已有 |
| [`tools/plugin-dev/`](tools/plugin-dev/README.md) | 写插件用的两个脚本：一条命令起装好插件的本机工作区，从示例复制出新插件 | 已有 |
| [`tools/check-shell-vars.mjs`](tools/check-shell-vars.mjs) | 查 shell 脚本里变量后面紧跟中文或全角标点的写法 | 已有；CI 的 `checks` 工作流每个 PR 都跑 |
| [`tools/check-coverage.mjs`](tools/check-coverage.mjs) 与 [`tools/coverage-thresholds.json`](tools/coverage-thresholds.json) | 各包单测的覆盖率阈值与它的核对脚本 | 已有；CI 的 `frontend`、`desktop` 工作流跑 |
| [`tools/check-licenses.mjs`](tools/check-licenses.mjs) 与 [`tools/license-allowlist.json`](tools/license-allowlist.json) | 许可白名单与它的核对脚本：查根 pnpm 工作区、`distribution/`、`apps/desktop/` 三棵依赖树里第三方包的许可 | 已有；CI 的 `licenses` 工作流在依赖有变动时跑。工作区服务的 NuGet 依赖还没查 |
| [`pm/`](pm/README.md) | 任务看板：一个任务一个 Markdown 文件，看板由 [`tools/pm.py`](tools/pm.py) 生成 | 已有 |
| [`patches/`](patches/README.md) | 对 DSH 源码的补丁，一处一个文件 | 占位：只有两个样例，没有用于任何构建 |
| [`contracts/`](contracts/README.md) | 从 Kun 发布的契约生成的类型（`@jx/contracts`）：收进来的契约原件、生成物，以及同步、生成与核对的脚本 | 已有：收了 Kun 登录渠道的契约，按 Kun 的标签钉住，认证页对着生成的类型在编译期核对；账号接口还没有进 Kun 的公开契约 |
| [`versions.json`](versions.json) 与 [`tools/check-versions.mjs`](tools/check-versions.mjs) | 版本矩阵与它的核对脚本：这一版匠心配哪一版 Kun、DSH 与工具链，说明见[版本矩阵](docs/17-versions.md) | 已有。核对是 `pnpm run check` 的第一步，CI 的 `contracts` 工作流也跑 |
| [`brand/`](brand/README.md) | 匠心 logo 的原图，不在任何代码许可之内 | 已有 |
| [`design/`](design/README.md) | 界面设计的静态 HTML 样张（客户端整体外壳 20 张画板、桌面欢迎页与浏览器登录样张、界面用色样张）及本机预览脚本，供前端实现对照结构与样式取值，不进构建产物 | 已有 |
| [`deploy/`](deploy/README.md) | 部署与可观测配置清单：K3s 集群版观测栈（OTel Collector、ELK、Prometheus、Grafana、链路追踪、最小权限节点调度 RBAC 与 Kun 预置 ConfigMap）及单机版按需 Aspire Dashboard Compose 叠加清单 | 已有可观测与节点监控清单；完整的两套产品部署清单仍在规划 |
| [`website/`](website/README.md) | 官网与开发文档，分别构建、独立发布 | 已有 |
| `.github/workflows/` | CI：`docs-site`、`frontend`、`workspace`、`contracts`、`pm`、`desktop`、`distribution`、`vendor`、`egress`、`licenses`、`checks`、`codeql` 十二个工作流 | 已有。各管什么、哪些检查只在本机跑，见 [AGENTS.md](AGENTS.md) 的「产品的代码」 |
| `docs/` | 平台的文档，见下面的[文档](#文档) | — |

同一批目录也列在 [AGENTS.md](AGENTS.md) 的「产品的代码」和[包与应用的去向](docs/15-packages.md)第 2 节，三处各管一面：有哪些目录、各放什么，以这张表为准；怎么装依赖、跑哪些检查，以 AGENTS.md 为准；到了哪一步、以后往哪去，以包与应用的去向为准。

仓库根上的 `package.json`、`pnpm-workspace.yaml`、`pnpm-lock.yaml` 是前端工作区；`.gitleaks.toml` 是密钥扫描的配置，已知的误报在里面逐条放行；[SECURITY.md](SECURITY.md) 写明安全问题怎么私下报告；[AGENTS.md](AGENTS.md) 是给编码代理的入口说明，`CLAUDE.md` 只指向它。

还没有的，都是规划，细节与先后见[路线](docs/13-roadmap.md)：

- 认证页的找回密码与申请开通、查看进度两个注册页，管理端里的成员与角色管理；企业版的托管工作区在 CubeSandbox 里按需创建、空闲回收；模型入口作为单独的服务跑、记用量，平台自带的密钥库。
- 设计规范的定稿；面向开发者和 Agent 的 MCP 与命令行入口；对话里的确认卡与「待确认」的页面。
- 用自然语言生成应用。
- 桌面端连部署好的平台验证（登录平台、用平台开放的模型这两步桌面壳里已有原型）、远程授权接口、智能体主体。
- 企业版与单机版两套各自的装配，和产品的部署清单。

Kun 的发布情况与安装入口，见 [Kun 的仓库](https://github.com/CavaiLAB/kun)。

## 许可

- 匠心自有的代码用 MIT 许可，全文见 [LICENSE](LICENSE)（已定）。
- 第三方组件保留各自的许可和版权声明（已定）。DSH 按 MIT 许可使用，产品里带着它的版权与许可声明；打进插件包的第三方代码，列在界面包和品牌包的 `NOTICE.md` 里。
- 匠心的 logo 和仓库里从它生成的图标不在 MIT 许可之内，照[品牌说明](brand/README.md)单独授权（已定）。

## 文档

文档里要写清楚四件事（已定）。各写在哪一篇、题目叫什么，是整理时的安排：

| 要写清楚的事 | 在哪一篇 |
|---|---|
| 平台是做什么的，设计理念是什么；匠心智伴、匠心智搭与工业企业背景 | [平台做什么与设计理念](docs/01-vision.md)、[工业智能制造](docs/02-industrial-forms.md) |
| DSH 更新之后要做哪些工作 | [DSH 更新之后做什么](docs/10-dsh-upgrade.md) |
| 别人怎么在这个平台上做开发 | [在平台上做开发](docs/11-development.md) |
| DSH 怎么与企业级平台交互：登录、模型服务这些由企业级平台提供 | [DSH 与企业级平台的对接](docs/09-dsh-integration.md) |

全部文档：

| 文档 | 回答什么 |
|---|---|
| [平台做什么与设计理念](docs/01-vision.md) | 平台做什么，面向谁，匠心智伴与匠心智搭如何服务办公与应用建设 |
| [工业智能制造](docs/02-industrial-forms.md) | 车间里的系统在平台上怎么做；工站、产线、工厂三级；设备与历史系统怎么接 |
| [产品形态](docs/03-product.md) | Web 端、桌面端、管理端各是什么；Agent 工作区怎么用；确认卡与「待确认」在哪里 |
| [总体架构](docs/04-architecture.md) | 匠心、Kun、DSH 各管什么；请求怎么走；权限与模型服务；部署的三条线 |
| [一切皆插件](docs/05-plugin-model.md) | 组件模型、表面、目录与安装；两种扩展；怎么用现成的生态组件；让智能体写插件 |
| [应用互通](docs/06-app-interop.md) | 应用之间怎么往来，在哪里声明，谁来批准 |
| [历史系统接入](docs/07-legacy-systems.md) | 企业里已有的系统怎么接进来，接到多深，怎么让 Agent 用上 |
| [Agent 协同](docs/08-agent-collaboration.md) | 每人有一个或多个 Agent 时，Agent 之间怎么沟通，人在哪里审核 |
| [记忆](docs/19-memory.md) | 一次会话之内和跨会话的记忆各由谁管；Agent 能记什么、记到哪、谁批准；哪些已定、哪些还是提议 |
| [DSH 与企业级平台的对接](docs/09-dsh-integration.md) | 登录、模型服务、权限、审计这些，谁提供、DSH 怎么用、现在到哪一步 |
| [DSH 更新之后做什么](docs/10-dsh-upgrade.md) | 上游的 DSH 出了新版，什么时候升、改哪几处、过哪些检查 |
| [接手指南](docs/21-handover.md) | 人或编码代理接手时从哪读起，一件活怎么接着做，组件、插件、连接器、客户端界面这几块关键设计各在哪 |
| [快速上手](docs/18-quickstart.md) | 刚拿到仓库，怎么在本机起工作区、看到示例插件、做出自己的第一个插件 |
| [在平台上做开发](docs/11-development.md) | 插件、页面、Kun 的组件、数据描述的应用各怎么做；开发者和 Agent 从哪里找组件、接口与示例 |
| [包与应用的去向](docs/15-packages.md) | 仓库里每个应用、包、插件、目录现在到了哪一步、以后往哪去；认证页、管理端、工作区各放在哪 |
| [设计规范](docs/16-design.md) | 匠心界面的设计规范，底稿：三类场景、基础层、组件、页面模板、可访问性、多语言 |
| [客户端界面设计](docs/22-client-design.md) | 客户端界面的设计稿：侧栏、对话区、右侧区域、搜索、成果、日程、插件、设置、登录窗口；哪些已定、哪些是提议、从哪一块开始做 |
| [遵循的标准](docs/12-standards.md) | 代码对着哪些国际标准，各做到哪一步 |
| [插件标准：技能与连接器](docs/20-plugin-standard.md) | 写插件的人照着写：布局、清单、技能、连接器、怎么登录、带界面的连接器、交付前的清单；平台这一侧还没做的列在文末 |
| [路线](docs/13-roadmap.md) | 里程碑与工作线，先做什么 |
| [协作约定](docs/14-governance.md) | 多人和编码代理一起干活的规则；方向怎么定；还有哪些事待定 |
| [版本矩阵](docs/17-versions.md) | 这一版匠心配哪一版 Kun、DSH 与工具链；每一项从哪来、怎么核对、升级时动哪里 |
| [术语表](docs/glossary.md) | 名字与常用术语各指什么 |

这些开发文档聚成了[独立文档站](https://jiangxin.zcclaw.cn/)，与面向使用者的[匠心官网](https://zcclaw.cn/)分别构建和发布。在本机跑起来的办法见 [website/README.md](website/README.md)。

## 参与

先读[协作约定](docs/14-governance.md)，再看 [CONTRIBUTING.md](CONTRIBUTING.md)：先读什么、分支与合并、提 PR 前自查。用编码代理（Codex、Claude Code 等）干活时，让它先读 [AGENTS.md](AGENTS.md)。要做的事登记在[任务看板](pm/README.md)，认领、改状态都用同一套命令。

产品的代码和平台的文档在本仓库，企业级框架的代码去 [Kun 的仓库](https://github.com/CavaiLAB/kun)提 PR。

发现安全问题，照 [SECURITY.md](SECURITY.md) 私下报告，不要写进公开的 issue 或 PR。
