# AGENTS.md：给编码代理的入口说明

这个仓库是**匠心工业智能体平台**的产品仓库，也是平台的主页。平台完整定位（已定）：匠心工业智能体平台是面向工业企业办公协同与应用建设的企业级 AI 原生平台。平台以自然语言交互为入口，融合智能体执行、身份权限、数据服务和业务工具，通过任务处理、人工确认与持续反馈，逐步推动业务需求向可运行、可维护的应用转化，构建可管理、可扩展、可追溯的工作环境。

- **匠心智伴**：企业 AI 工作伙伴，面向任务办理、资料处理和业务协作。
- **匠心智搭**：面向自然语言驱动的业务应用构建、验证与维护。

结构只这样说：匠心是产品，代码在本仓库（已定），目录和约定见下面「产品的代码」；Kun 是企业级框架，代码在 `CavaiLAB/kun`；DSH 是上游的 Agent 运行时，版本钉死，不改它的源码。

`docs/` 里是平台的文档：平台做什么与设计理念、工业智能制造、产品形态、总体架构、插件模型、应用互通、历史系统接入、Agent 协同、记忆、DSH 的对接与升级、接手指南、快速上手、在平台上做开发、包与应用的去向、设计规范（底稿）、客户端界面设计（设计稿）、遵循的标准、路线、协作约定、版本矩阵。

## 先读什么

1. [README.md](README.md)：平台是什么，匠心、Kun、DSH 各管什么，仓库里现在有什么。
2. [docs/glossary.md](docs/glossary.md)：名字与术语各指什么。
3. [docs/14-governance.md](docs/14-governance.md)：协作约定。方向怎么定、还有哪些事待定，都在里面。文档里标「已定」的才是已定。
4. 要改产品的代码，再读下面「产品的代码」和那个目录里的 README。
5. 要认领或登记任务，读 [pm/README.md](pm/README.md)：任务看板怎么用、编号怎么取、提交信息怎么带任务编号。
6. 接手别人做到一半的活，或者要找组件、插件、连接器、客户端界面这几块设计各在哪，读 [docs/21-handover.md](docs/21-handover.md)。

## 规则

- 文档用中文。
- 不写参考平台和对标项目的名字。DSH 是产品的依赖，文档里称呼它写「DSH」，不写它的全称；代码里躲不开的包名和配置行名，照引的上游原文（源码、提示词、界面上的文字），以及许可与商标声明，照写。
- 分清「已定」「提议」「待定」「延期」「带条件」「按提议推进」。产品负责人没有裁定的事，不写成已定；需要拍板的问题登记出来，不自行决定。纯技术的选择也不自行定，交给整理者，见[协作约定](docs/14-governance.md)第 3 节。
- 本仓库不放决策记录，文档和注释里不写裁定的编号。定了的事直接写进对应的文档。
- 说现状的时候写清是「已有」（已经实现）还是「规划」，不把规划写成已经实现。
- 平台的完整定位使用开头这一段；官网围绕「匠心智伴」的办公协同和「匠心智搭」的智能搭建组织内容，不把工业现场作为唯一主线。2026-11-26 起不再用的几种说法，新写的文字里不要出现，见[协作约定](docs/14-governance.md)第 5 节。「形态」这个词只用来说部署的两种形态。
- 本仓库是公开的。不放密钥和内部地址，不放还没修复的安全问题的细节，不放私有仓库的内部实现细节；不放产品清单与建设状态；对私有的来源产品只写可以承接的能力类别，不写功能盘点与差距，也不写它的名字。见[协作约定](docs/14-governance.md)第 11 节。这些对代码、注释、测试数据和提交说明一样适用，另外不留本机路径和用户名。
- 只写现在的名字和位置：不写前端框架的旧名、旧仓库的地址，不用「原」加框架名指代来源，不讲改名的经过；讲位置写路径或现在的名字。历史文档、给使用者的迁移指南、改名与导入工具除外。见[协作约定](docs/14-governance.md)第 11 节。
- 企业级框架的代码在 `CavaiLAB/kun`：.NET 项目在 `src/`，组件清单在 `plugins/`。要改它去那个仓库，按那边的 `AGENTS.md` 办。Kun 的历史文件与本仓库文档里标「已定」的内容有出入时，以本仓库的为准。产品的代码在本仓库，见下一节。
- 归档的前端仓库只读。 `CavaiLAB/sanyuan-agent` 保留，暂不维护。
- 改了一处口径，把引用它的其他文档一起改掉：Kun 的 README 与文档引用这里的名称与分工。
- 改动走分支和 PR，不直接推 `main`。建仓期间的初始文档除外，见[协作约定](docs/14-governance.md)第 2 节。
- 分支名以自己的前缀开头。提交的作者用每次提交的环境变量给，rebase、amend 时也带上，不为此改全局的 git 配置；代理参与的提交，信息末尾加一行 `Co-Authored-By:` 写明是哪个代理。改了产品行为的 PR，在 [CHANGELOG.md](CHANGELOG.md) 的「未发布」下加一条。见[协作约定](docs/14-governance.md)第 2、9 节。
- 几方合作做一件活时，照[协作约定](docs/14-governance.md)第 9 节现在的做法。做实施的：照任务单的范围做，不碰任务单里说不能碰的地方；从最新的 `main` 开分支，开 PR，不自己合并，等独立验收；退回的意见在原分支上追加提交来改，不改写已经推送的历史；合并以前把 `main` 合回分支、重跑检查。几路并行时，入口文件（`README.md`、`AGENTS.md`、`CONTRIBUTING.md`）只由一路改，别的路把要改的句子交给那一路。
- 要做的事登记在[任务看板](pm/README.md)。动手前先认领：`python3 tools/pm.py set <编号> --status doing --owner <名字> --by <名字> --note "开始"`；开 PR 时置 `review`，合入以后置 `done`，把「验收」里做完的项打勾。日志署实际的人名或代理名。提交信息的标题末尾带任务编号，比如 `[JX-ADM-003]`。要人拍板的事不建成任务：写进对应文档的「待定」或协作约定第 10 节，等它的任务置 `blocked`。

## 产品的代码

都在仓库根下。各目录怎么用，看它自己的 README。

| 目录 | 是什么 | 包管理与检查 |
|---|---|---|
| [`distribution/`](distribution/README.md) | 发行目录：钉死版本的 DSH、以 tarball 装入的插件包、按文件名叠加的配置补丁、启动器 `bin/jx-dsh` 与启动前检查 `bin/jx-preflight.mjs`。Web 端和桌面端共用 | npm。`npm ci --ignore-scripts`，然后 `node bin/jx-preflight.mjs`；跟着 DSH 版本走的地方用 `node distribution/scripts/check-dsh-version.mjs` 核对，升级前后的基线见 [distribution/README.md](distribution/README.md) 的「基线」；入库的插件包产物和源码对不对得上，用 `node distribution/scripts/check-vendor.mjs` 核 |
| [`apps/web/`](apps/web/README.md) | Web 端：本机起 Web 端的脚本，放在反向代理后面的配置与验证；`local/` 在本机连已部署的单机版、打开 Web 管理端；`managed/` 是托管工作区过渡实现的实例镜像 | 用 `distribution/` 装好的依赖；`apps/web/dev.sh` 在本机起假模型和 Web 端。`local/` 与反向代理的验证要 Docker |
| [`services/workspace/`](services/workspace/README.md) | 工作区服务（C#）：接 Kun 的登录与模型服务，把登录的成员送到自己的 DSH 实例；过渡的实现 | .NET 10。构建时引用 Kun 的源码检出（`-p:KunRoot=`），命令见它的 README |
| [`apps/desktop/`](apps/desktop/README.md) | 桌面端：薄的 Electron 壳，里面跑发行目录里的 DSH | npm。`npm test`（单测不需要先装依赖）；覆盖率阈值在仓库根跑 `node tools/check-coverage.mjs --group desktop`；启动与打包的准备见它的 README |
| [`apps/console/`](apps/console/README.md) | 匠心工业平台 Web 底座宿主（`@jx/console`）：单工程双入口，输出管理端最低配置底座（`dist/admin/`，`/admin/`：控制台、应用中心、集成中心、系统管理与单机版日志）与认证页（`dist/auth/`，`/login/`） | 根 pnpm 工作区。`pnpm --filter @jx/console check`；认证页浏览器回归见 [`apps/console/auth/README.md`](apps/console/auth/README.md) |
| [`platform/`](platform/README.md) | 匠心工业平台（管理端）插件与应用目录（与客户端 `plugins/` 物理隔离）：`platform/plugins/*` 为底座插件（`auth-bundle`、`auth-login`、`auth-setup`、`auth-setup-standalone`、`auth-setup-cluster`、五个独立登录渠道 `auth-password` / `auth-email` / `auth-sms` / `auth-wechat` 含 `miniprogram/` / `auth-sso`，以及 `integrations`、`connections`）；`platform/apps/*` 为通过应用中心按需安装启用、各自独立授权的 Cordis 应用（算力与推理 `compute-inference`、智能中心 `intelligence-center`、OTA 软件市场 `ota-market`、K8s 版 `cluster-observability`） | 根 pnpm 工作区。`pnpm run check`；微信小程序端在 `platform/plugins/auth-wechat/miniprogram/` 运行 `node --test tests/*.test.cjs` 和 `node prepare.mjs --preview` |
| [`packages/`](packages/README.md) | 共享库（不是插件）：`@jx/ui-kit`（DSH 规范补齐组件库）、`@jx/platform`（平台契约与独立 Cordis 宿主 SDK）、`@jx/console-workbench`（管理端与插拔应用共用的工作台原语与契约类型）、`@jx/plugin-build`（DSH 插件构建脚本 `jx-dsh-plugin-build`） | 根 pnpm 工作区。`pnpm run check` 统一跑类型检查、单测与构建 |
| [`plugins/`](plugins/README.md) | 客户端（DSH 工作区）Cordis 插件目录：品牌包 `brand-theme`、桌面账号行 `desktop-account`、个人资料 `user-profile`、上下文洞察 `context-insights`、遥测上报 `telemetry-reporter`、企业插件样板 `enterprise-workbench`，以及本机试用的 `mcp-apps`、`dev-tasks` | 根 pnpm 工作区。`pnpm run check` |
| [`examples/`](examples/hello-plugin/README.md) | 照着学的示例插件 `@jx/hello-plugin`（班次交接），不进发行目录；[`examples/plugins/`](examples/plugins/README.md) 是社区通行布局的样板插件（GitHub、Excalidraw）和在本机跑通导入、凭据与界面整条链的脚本，不是 Cordis 插件 | 根 pnpm 工作区。`pnpm --filter @jx/hello-plugin check`；在本机看它：`pnpm run dev:plugin`。`examples/plugins/` 不进 pnpm 工作区：`examples/plugins/run-local.sh`，先照它的 README 准备开源版 Excalidraw，mcp-app 阶段还要无头 Chromium；在浏览器里看图用 `examples/plugins/demo-mcp-app.sh`；不出网的 Excalidraw 先跑 `examples/plugins/excalidraw/offline/build.sh`（没构建时 `run-local.sh` 那一段报跳过） |
| [`sandbox/`](sandbox/desktop/README.md) | jx-sandbox：以 CubeSandbox 的基础镜像为底的单容器 XFCE 桌面，人和 Agent 操作同一个桌面，加一个接管验证页；另有可选的办公镜像 | 本机 Docker。运行 `sandbox/desktop/run-local.sh` |
| [`tests/egress/`](tests/egress/README.md) | 外联检查：在不通外网的容器网络里看实例想连哪些地址 | 要 Docker |
| [`tools/mock-model/`](tools/mock-model/README.md) | 本机的假模型服务 | 只用 Node 自带模块。`node --test tools/mock-model/test/` |
| [`tools/mock-connector/`](tools/mock-connector/README.md) | 本机假连接器：要 Bearer 令牌的最小 MCP 服务，顶替带登录的远程服务；可以挂上一个 MCP 界面夹具；`MOCK_CONNECTOR_AUTH=oauth` 时当 OAuth 的受保护资源，经假授权服务器的内省核令牌 | 只用 Node 自带模块。`node --test tools/mock-connector/test/` |
| [`tools/mcp-runner/`](tools/mcp-runner/README.md) | 服务器端 MCP 代码包（`npx` / `uvx`）受控隔离沙箱服务：校验命令与包名白名单，支持按需唤醒（空闲自动回收）与极速常驻热备，把 `stdio` JSON-RPC 桥接为供 Kun 内部调用的受保护 HTTP 接口 | 只用 Node 自带模块。`node --test tools/mcp-runner/test/` |
| [`tools/mock-oauth/`](tools/mock-oauth/README.md) | 本机假授权服务器：预登记客户端的授权码流程（PKCE、resource 定受众、刷新令牌轮换、吊销、内省），带允许/拒绝页和故障注入；和 OAuth 方式的假连接器一起当连接器登录的替身 | 只用 Node 自带模块。`node --test tools/mock-oauth/test/`，其中 `flow.test.mjs` 起假连接器走整条流程 |
| [`tools/plugin-import/`](tools/plugin-import/README.md) | 插件导入器：把社区通行布局的插件转成 DSH 的技能目录和配置补丁（只插入新行），附凭据替身；`--mcp-apps` 方式把服务交给 `@jx/mcp-apps` 登记 | 只用 Node 自带模块；补丁的结构自检要用发行目录里 DSH 的 YAML 解析器（`distribution/` 先装依赖）。`node --test tools/plugin-import/test/` |
| [`tools/dev-env/`](tools/dev-env/README.md) | 本机联调环境：一条命令起真的 Kun（平台宿主带同进程的身份服务与模型组件，加网关）和假模型上游，种好账号、演示工作空间和开放的模型 | 要 Docker、.NET SDK 10 和 Kun 的源码检出（`JX_DEVENV_KUN_ROOT`）。`tools/dev-env/dev-env.sh up`、`status`、`down` |
| [`tools/plugin-dev/`](tools/plugin-dev/README.md) | 写插件用的脚本：起装好插件的本机工作区、从示例复制新插件 | `pnpm run dev:plugin [-- <插件目录>]`、`pnpm run dev:plugin:stop`、`pnpm run new:plugin -- <名字>`。改了 `workspace.sh` 跑 `node tools/check-shell-vars.mjs`，再在 `LANG=zh_CN.UTF-8` 和 `LANG=C` 下各起停一次 |
| [`tools/check-shell-vars.mjs`](tools/check-shell-vars.mjs) | 查 shell 脚本里变量后面紧跟中文或全角标点的写法 | 只用 Node 自带模块。改了 shell 脚本就跑，见下面 shell 脚本那一条 |
| [`tools/check-coverage.mjs`](tools/check-coverage.mjs) 与 [`tools/coverage-thresholds.json`](tools/coverage-thresholds.json) | 各包单测的覆盖率阈值：逐包带覆盖率跑单测，行、分支、函数任何一项低于阈值就失败 | 只用 Node 自带模块。先在仓库根 `pnpm install`，再 `node tools/check-coverage.mjs --group frontend`；桌面壳是 `--group desktop`，不用装依赖。确实要降阈值的，改阈值文件并在 PR 里写明原因 |
| [`tools/check-licenses.mjs`](tools/check-licenses.mjs) 与 [`tools/license-allowlist.json`](tools/license-allowlist.json) | 许可白名单：查根 pnpm 工作区、`distribution/`、`apps/desktop/` 三棵依赖树里第三方包的许可，进产品的包许可不在白名单里、也不在哪一族例外里就失败，开发用的只提示 | 只用 Node 自带模块。先在仓库根 `pnpm install`，再 `node tools/check-licenses.mjs`；另两棵树读锁文件，不用装。白名单以外的许可要放行，在 `exceptions` 里按包名族加一条、写明理由 |
| [`pm/`](pm/README.md) | 任务看板：一个任务一个 Markdown 文件，看板页由 [`tools/pm.py`](tools/pm.py) 生成，生成物不进 git | 只用 Python 3 标准库。改了任务文件或看板脚本，跑 `python3 tools/pm.py validate` |
| [`patches/`](patches/README.md) | 对 DSH 源码的补丁，一处一个文件 | `apps/desktop/scripts/check-patches.sh` |
| [`contracts/`](contracts/README.md) | 从 Kun 发布的契约生成的类型（`@jx/contracts`）：收进来的契约原件、生成物，以及同步、生成与核对的脚本 | 根 pnpm 工作区。`pnpm --filter @jx/contracts test` 核对原件与生成物；换 Kun 的契约用 `sync:kun`，见它的 README |
| [`versions.json`](versions.json) 与 [`tools/check-versions.mjs`](tools/check-versions.mjs) | 版本矩阵与它的核对脚本，说明见 [docs/17-versions.md](docs/17-versions.md) | 只用 Node 自带模块。`pnpm run versions:check`，也是 `pnpm run check` 的第一步 |
| [`brand/`](brand/README.md) | 匠心 logo 的原图，不在任何代码许可之内 | — |
| [`design/`](design/README.md) | 界面设计的纯标准静态 HTML 样张（客户端外壳 20 张画板、桌面登录全流程、界面用色与对比度）及零依赖本机预览脚本，不参与构建、不进发行包 | 只用 Node 自带模块。`node design/serve.mjs` 在本机起预览台 |
| [`deploy/`](deploy/README.md) | 部署与可观测配置清单：K3s 集群版观测栈（`deploy/k3s/observability/`）与单机版按需 Aspire Dashboard 叠加清单（`deploy/standalone/observability/`） | Kustomize 与 Compose。`kustomize build deploy/k3s/observability` 校验集群观测栈清单 |

这张表不列文档站和 CI：官网与开发文档 `website/` 见下面的「官网与开发文档」，CI 见「改代码时守这几条」里讲 CI 的那一条。同一批目录也列在 [README.md](README.md) 的「现状」和 [docs/15-packages.md](docs/15-packages.md) 第 2 节，三处各管一面：有哪些目录、各放什么，以 README 为准；怎么装依赖、跑哪些检查，以这张表为准；到了哪一步、以后往哪去，以 docs/15 为准。目录有增减或改了用途，三处一起改。

登录、工作区和管理端等产品页面都在本仓库重新设计，认证与会话用 Kun 的接口；全部前端页面（管理端与认证页）均基于 Cordis 插件实现。界面照匠心自己的设计规范：以 DSH 的视觉变量和组件为底，加匠心的主色（缺省是蓝色，匠心红留作管理端可选的主题色），匠心自己定品牌色、版式和各场景的用法，不另起一套取值（已定）。落到代码上就是 DSH 原语优先，缺失部分由 `@jx/ui-kit` 补齐，品牌配色由 `@jx/brand-theme` 提供。各个页面放在哪个目录，见 [docs/15-packages.md](docs/15-packages.md)；写界面先看 [docs/16-design.md](docs/16-design.md)、[docs/22-client-design.md](docs/22-client-design.md)，并对照 [`design/`](design/README.md) 下的静态 HTML 样张核对结构、间距与样式角色。

改代码时守这几条：

- 仓库根是统一的 pnpm 工作区（`pnpm-workspace.yaml`、`package.json`、`pnpm-lock.yaml`），涵盖 `packages/*`、`platform/plugins/*`、`platform/apps/*`、`plugins/*`、`examples/*`、`apps/console` 与 `contracts`；统一在根上跑 `pnpm install` 与 `pnpm run check`，`check` 第一步是版本矩阵的核对。`website/` 是独立子工作区（自带 `website/pnpm-workspace.yaml` 与锁文件），在 `website/` 里照常 `pnpm install --frozen-lockfile`。`distribution/` 与 `apps/desktop/` 仍用 npm。
- DSH 的版本钉死在 `distribution/package.json` 和根 `pnpm-workspace.yaml` 的 catalog 里（现在是 `0.2.2-rc.5`），不写范围。各包的 `engines.dsh` 和 DSH 依赖跟它保持一致。升级照 [distribution/README.md](distribution/README.md) 的「升级 DSH」做。
- 钉住的版本（Kun、DSH、Node、pnpm、Electron、.NET）汇总在版本矩阵里：仓库根的 `versions.json` 与 [docs/17-versions.md](docs/17-versions.md)。改了其中任何一项的来源，或者重新同步了 Kun 的契约，`versions.json` 和那一篇的两张表一起改，再跑 `pnpm run versions:check`。
- 不改 DSH 的源码。我们的东西只有自己写的插件包和叠在 DSH 配置上的补丁；绕不过去的改动一处一个补丁放进 `patches/`，文件头写原因和撤销条件。
- 改了 `plugins/` 下进发行目录的 DSH 插件包（`brand-theme`、`enterprise-workbench`）或 `@jx/ui-kit` / `@jx/plugin-build`，跑 `distribution/scripts/vendor-packages.sh`，把 `distribution/vendor/` 下的 tarball、`distribution/package.json`、`distribution/package-lock.json` 和它生成的 `distribution/patches/70-*.yml`、`80-*.yml` 一起提交。生成的补丁不要手改。
- 启动 DSH 一律经 `distribution/bin/jx-dsh` 或桌面壳。它们会显式设 `DSH_HOME`、`DSH_AGENTS_HOME`，并用补丁把默认工作区放进状态目录。直接跑 `dsh` 时这三样缺一不可，不然会读写这台机器上别人自己的 DSH 状态（`~/.dsh`、`~/.agents`、`~/Documents/deepseek-harness`）。`tools/plugin-dev/workspace.sh` 装开发中的插件时直接调 `dsh plugin --profile web add`：这一步只在配置档目录里跑 pnpm、不启动 DSH，`DSH_HOME`、`DSH_AGENTS_HOME` 照样显式给；起 Web 端仍经启动器。
- 本机试用走假模型（`tools/mock-model/`），不用真的模型密钥，不登录任何上游账号。
- 桌面端、管理端、认证页要对着真的平台跑，用 [`tools/dev-env/`](tools/dev-env/README.md) 在本机起，不连已部署的环境。
- 本机试用时，和这台机器上别的东西隔开：
  - 状态目录显式指到新建的临时目录，试完删掉：DSH 的 `DSH_HOME`、`DSH_AGENTS_HOME`，桌面壳的 `JX_DESKTOP_STATE_DIR`。不靠默认位置。
  - 不碰这台机器上用的人自己装的应用（装好的桌面端、DSH 等）和它们的状态目录。
  - 容器、镜像标签、Compose 项目名用自己的前缀，只停、只删自己建的。
  - 停进程只按自己记下的 PID，停之前确认那还是自己起的进程；不用 `pkill`、`killall` 这类按名字结束进程的命令。
  - 不连线上环境：部署好的平台、集群，以及它们的数据库与缓存。
- CI 有十二个工作流，在 `.github/workflows/` 下：
  - `docs-site`：每个 PR 都跑，做站点脚本的类型检查与单测，再分别构建官网与开发文档，死链与失效的锚点会让它失败；根目录的 `README.md`、`docs/`、`website/` 或这个工作流在 `main` 上有变更时，只把开发文档发布到 `docs-site` 分支；官网由 Cloudflare 从主干独立构建。
  - `frontend`：前端工作区（`apps/console/`、`platform/`、`packages/`、`plugins/`、`examples/`，以及根上的 `package.json`、`pnpm-workspace.yaml`、`pnpm-lock.yaml`、`tsconfig.base.json`）、`brand/`、根目录的 `README.md`，或覆盖率的脚本与阈值有改动时，在 PR 上和推到 `main` 时跑：先跑微信确认小程序的测试与预览构建，再在仓库根跑全量类型检查与单测（单测里含认证页的无障碍自动检查），查各包单测的覆盖率阈值，最后构建。
  - `workspace`：改到 `apps/web/`、`services/workspace/` 或 `distribution/` 的 PR 上跑：校验 `apps/web/local/` 的 Compose 配置，在容器里试它的转发规则；对着钉住提交的 Kun 源码发布工作区服务；构建托管实例的镜像（`apps/web/managed/`），在镜像里经启动器把实例起三次冒烟（设置读写与重启后保留、不提供 MCP 服务器的管理、权限的默认值固定、只能使用平台开放的模型），顺带跑一次发行目录的启动前检查。
  - `contracts`：改到 `contracts/`、版本矩阵，或矩阵读到的那些文件（几个 `package.json` 与锁文件、`pnpm-workspace.yaml`、托管实例的 `Dockerfile`、工作区服务的 README 与项目文件、`workspace` 工作流）时，在 PR 上和推到 `main` 时跑：核对版本矩阵与各处的来源，核对收进来的契约与生成的类型，再跑全量类型检查。
  - `pm`：改到 `pm/`、`docs/`、`tools/pm.py` 或这个工作流时，在 PR 上和推到 `main` 时跑：校验任务文件，再确认看板能生成，不发布。
  - `desktop`：改到 `apps/desktop/`、`distribution/`，或桌面壳的单测读到的文件（假模型、托管实例的模型适配器与 `Dockerfile`、根锁文件与 `pnpm-workspace.yaml`）、覆盖率的脚本与阈值时，在 PR 上和推到 `main` 时跑：用 Node 24 跑桌面壳的单测（`npm test`，不装依赖），再查覆盖率阈值。
  - `distribution`：改到 `distribution/`，或者别处写着 DSH 版本、要跟着改的文件（`node distribution/scripts/check-dsh-version.mjs --list` 列着）时，在 PR 上和推到 `main` 时跑：按锁文件装发行目录、过启动前检查，再核对跟着 DSH 版本走的地方、入库的预设补丁和按钉住的 DSH 重新生成的一样（`node distribution/scripts/gen-presets-patch.mjs --check`）、合成配置的基线，做设置锁定验证（`node distribution/tests/settings-lock.mjs --check`，和入库的基线比），最后跑自动压缩的行为检查（`node distribution/tests/compaction-check.mjs`）。
  - `vendor`：改到进发行目录的插件包（`plugins/brand-theme/`、`plugins/enterprise-workbench/`）、`packages/ui-kit/`、`packages/plugin-build/`、`brand/`，发行目录的依赖、补丁与脚本，或根上的工作区配置时，在 PR 上和推到 `main` 时跑：`node distribution/scripts/check-vendor.mjs` 从源码重新构建、打包，核对 `distribution/vendor/` 下入库的 tarball、`distribution/package.json`、`distribution/package-lock.json` 与生成的补丁。
  - `egress`：改到发行目录的启动器、补丁、依赖、`.npmrc` 或 `vendor/`，或者 `tests/egress/`、假模型时，在 PR 上和推到 `main` 时跑，也可以手动触发：构建三个镜像，跑两遍外联检查，再用 `tests/egress/baseline.mjs` 和入库的基线比。
  - `licenses`：改到三棵依赖树的清单或锁文件（根上的 `package.json`、`pnpm-workspace.yaml`、`pnpm-lock.yaml` 与各工作区包的 `package.json`，`distribution/` 与 `apps/desktop/` 的 `package.json`、`package-lock.json`），或许可脚本与白名单时，在 PR 上和推到 `main` 时跑：按锁文件装好根工作区，再 `node tools/check-licenses.mjs`。进产品的包许可不在白名单里、也不在哪一族例外里就失败；开发用的包只提示。
  - `checks`：每个 PR 和推到 `main` 时都跑：shell 脚本的变量写法（`node tools/check-shell-vars.mjs`）；gitleaks 按 `.gitleaks.toml` 扫当前提交可达的全部历史，已知的误报在那个文件里逐条放行。
  - `codeql`：每个 PR、推到 `main` 时和每周一次：CodeQL 分析 JavaScript/TypeScript 与 C#，结果进仓库的代码扫描。有告警不会让这个工作流失败，PR 上新出现的告警由代码扫描的检查标出。

  其余检查只在本机跑（上表最后一列）：桌面壳的冒烟与自检、反向代理验证、插件开发脚本在两种语言环境下的起停、源码补丁的检查、认证页的浏览器流程、品牌回归的基线对比。
- 仓库里的 shell 脚本，变量后面紧跟中文或全角标点时写 `${名字}`，不写 `$名字`。macOS 上的 bash 在 UTF-8 的语言环境下会把后面那个字的第一个字节读进变量名，脚本报变量未定义就退出；没设语言的环境里看不出来。改了 shell 脚本跑 `node tools/check-shell-vars.mjs`（CI 的 `checks` 工作流每个 PR 也跑），启动用的脚本再在 `LANG=zh_CN.UTF-8` 下跑一遍。
- 代码里的标识符用英文，注释和说明用中文。

## 官网与开发文档

`website/` 共用 Rspress 和依赖，独立构建官网 `https://zcclaw.cn` 与开发文档 `https://jiangxin.zcclaw.cn`。官网只有首页、插件、使用说明和下载页，应用场景位于首页，不引入开发文档或其搜索索引。用法与约束见 [website/README.md](website/README.md)。

- 开发文档的来源只有根目录的 `README.md` 和 `docs/`；官网入口在 `website/pages/`，页面组件放在 `website/components/`。代码旁边的 README 不进站点；`docs/` 里要指向它们（或仓库里任何 `docs/` 以外的文件）时，写完整的 GitHub 地址（`https://github.com/CavaiLAB/jiangxin/blob/main/<路径>`），写相对路径会被当成死链。根目录的 `README.md` 里照常写相对路径。`docs/` 里只放平台层面的内容：裁定、产品里有什么、术语；工程上的说明写在代码旁边。
- `docs/index.md` 与 `docs/overview.md` 是生成物，不进 git，不要手改。官网页面改 `website/components/`，文档总览改根目录的 `README.md`。同步脚本安全清理带生成标记的旧官网入口，遇到人工同名文件会停止。Kun 的文档在 Kun 的仓库里，站点导航里的「Kun」链到那里。
- 改了 `README.md` 或 `docs/` 下的文档，在 `website/` 下跑 `pnpm build:docs`：死链和失效的锚点会让构建失败。PR 上 CI 跑的是同样的检查。
- 图用 Mermaid 语法写在 `` ```mermaid `` 代码块里。站点在构建时把它渲染成静态图，画不出来构建会失败；站点上的排版和 GitHub 上不一样。
- 文档、站点项目或站点工作流的变更合并到 `main` 后，CI 只把开发文档发布到 `docs-site` 分支；官网由 Cloudflare 从主干独立构建。那个分支是发布产物，不要在上面提交。
- `docs/` 顶层新增页面，在 `docs/_meta.json` 里登记。
- 每做一个匠心插件，在同一个 PR 里给文档站的[插件目录](docs/plugins/index.md)增加独立条目。写清「功能介绍」「如何使用」「代码位置」，链接到具体实现文件。宿主内注册的插件与示例也要登记。插件入口、用法或源码位置变更时同步更新，移除时同步清理。
- 文档图片放在 `docs/_images/` 下，用相对路径引用。官网可按需导入设计图，原创插画与预览短片放在 `website/assets/`，来源和制作方式写在 `website/media/README.md`。界面示意图要写明是示意，图里不出现真实的企业、人名与数据。
- 改了 `website/scripts/`，跑 `pnpm test` 与 `pnpm typecheck`。
