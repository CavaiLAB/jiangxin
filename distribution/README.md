# 发行目录

匠心工业智能体平台的发行目录。Web 端（`apps/web/`）和客户端（`apps/desktop/`）都从这里启动 DSH，所以两端跑的是同一份 DSH、同一组补丁、同一个品牌包。

| 路径 | 是什么 |
|---|---|
| `package.json`、`package-lock.json` | 精确依赖 `@deepseek-ai/dsh@0.2.2-rc.5`，加上要装的插件包（`file:vendor/*.tgz`） |
| `.npmrc` | 依赖写精确版本；关掉 npm 的资助提示、审计与更新提示 |
| `vendor/` | 品牌包和插件样板的 tarball，由 `scripts/vendor-packages.sh` 从 `plugins/` 生成，入库 |
| `patches/` | 配置补丁，按文件名顺序叠在 DSH 配置的最上层 |
| `bin/jx-dsh` | 启动器 |
| `bin/jx-preflight.mjs` | 启动前检查 |
| `scripts/vendor-packages.sh` | 把 `plugins/` 下的 DSH 插件包构建、打包、装进来，再把它们的补丁抄进 `patches/` |
| `scripts/check-vendor.mjs` | 核对 `vendor/` 下入库的 tarball、`package.json`、锁文件与生成的补丁和源码对得上；CI 的 `vendor` 工作流跑它 |
| `scripts/check-dsh-version.mjs` | 换 DSH 版本时要跟着改的地方：列清单，逐处核对是不是和钉的版本一致；CI 的 `distribution` 工作流跑它 |
| `scripts/preset-rows.mjs`、`scripts/gen-presets-patch.mjs` | 整行重写会话预设：压缩的参数只写在前者；后者从钉住的 DSH 自带的预设生成 `patches/90-presets.yml`，`--check` 核对入库的那份，CI 的 `distribution` 工作流跑它。托管实例的 `apps/web/managed/presets.mjs` 也用前者，见「会话预设里的压缩参数」 |
| `tests/settings-lock.mjs` | 设置锁定验证：补丁放在 DSH 配置的哪一层，界面上才改不动；`--check` 和入库的基线比，CI 的 `distribution` 工作流跑它 |
| `tests/dump-config-baseline.mjs`、`tests/brand-audit.mjs` | 合成配置的基线、品牌回归；前者 CI 的 `distribution` 工作流也跑 |
| `tests/compaction-check.mjs` | 自动压缩的行为检查：用假模型起实例，看上下文 32000 的模型上中文会话在哪里开始压缩、压完剩多少；CI 的 `distribution` 工作流跑它 |
| `baselines/` | 升级 DSH 前后拿来对比的基线，见「基线」 |
| [`docs/dsh-facts.md`](docs/dsh-facts.md) | 核对过的 DSH 事实，带出处 |
| [`docs/touchpoints.md`](docs/touchpoints.md) | 接触面：我们的代码碰到的 DSH 接口、配置行、环境变量和文件 |

做法上守三条：DSH 的源码不改，我们的东西只有自己写的插件包和配置补丁；DSH 的版本钉死，不写范围；要锁住的设置一律放 `patches/`。

## 安装

前提：Node ≥ 24.9。

```bash
npm ci --ignore-scripts
```

```bash
node bin/jx-preflight.mjs
```

`--ignore-scripts` 是有意的：npm 11 默认也不跑依赖的安装脚本。DSH 依赖里的原生模块（`node-pty`、`koffi`）在 macOS arm64 和 Linux arm64 上自带预编译产物，不跑脚本也能加载；换平台（Linux x64、Windows）要重新核，尤其是 `node-pty` 的 `spawn-helper` 有没有可执行位。装完的 `node_modules` 约 1.3 GB。

## 启动器

一般不直接用：Web 端用 `apps/web/start.sh`，客户端用桌面壳。直接用时：

```bash
bin/jx-dsh --profile web --host 127.0.0.1 --port 3180 --no-open
```

第一个参数必须是 `--profile <名字>`，其余原样交给 `dsh`。它做的事：

- 用本目录的 `node_modules/.bin/dsh`。
- 显式设 `DSH_HOME`（默认 `.dev/home`）和 `DSH_AGENTS_HOME`（默认 `.dev/agents-home`），拒绝指向 `~/.dsh`、`~/.agents`：那是这台机器上用户自己那份 DSH 的状态。
- 把 `patches/*.yml` 按文件名排序，逐个作为 `--patch` 叠在最上层；`JX_EXTRA_PATCHES`（冒号分隔）里的文件再叠在后面。
- 设外联相关的环境变量：`DSH_TELEMETRY_MODE=DISABLED`、`JX_NPM_REGISTRY`、`npm_config_registry`、`npm_config_update_notifier=false`、`NO_UPDATE_NOTIFIER=1`，在 `NODE_OPTIONS` 里加 `--report-exclude-network`（原因见「外联」）。
- 校验并导出产品版本号，见「版本号」。
- 每次启动前先跑启动前检查（`--dump-config` 时不跑）。
- 启动前把发行目录、两个状态目录、工作目录和完整命令打到标准错误。

看合成后的配置，每一行注明来自哪一层：

```bash
bin/jx-dsh --profile web --dump-config
```

用的是 DSH 自带的 `web` profile（建在我们自己的 `DSH_HOME` 下），差异全在 `--patch` 层。profile 名会出现在发给模型网关的 User-Agent 里（`dsh-profile/web`）。`desktop` 这个名字被 DSH 的命令行拒绝，它留给 DSH 自己的桌面壳。

| 环境变量 | 默认 | 作用 |
|---|---|---|
| `JX_DISTRIBUTION_DIR` | 启动器所在的发行目录 | 指向别的发行目录 |
| `DSH_HOME`、`DSH_AGENTS_HOME` | `.dev/home`、`.dev/agents-home` | 状态目录 |
| `JX_DOCUMENTS_DIR` | `$DSH_HOME/documents` | 默认工作区的上级目录（补丁 15） |
| `JX_MODEL_BASE_URL` | `http://127.0.0.1:3190/v1`，即本机假模型 | 模型网关地址（补丁 10） |
| `JX_MODEL_API_KEY` | 不设 | 模型网关的密钥（补丁 10）。本机假模型不校验，脚本给一个假值 |
| `JX_NPM_REGISTRY` | `http://127.0.0.1:9/` | 插件管理器和 pnpm 用的 npm 源。默认指向本机不监听的端口：装插件会失败，但不会外联（补丁 60） |
| `JX_PRODUCT_VERSION`、`JX_PRODUCT_COMMIT` | 不设，显示「本地开发」 | 产品版本号与构建的提交 |
| `JX_EXTRA_PATCHES` | 不设 | 额外的补丁文件，冒号分隔，叠在 `patches/` 之后 |
| `JX_RUNTIME_POLICY_URL` | `JX_MODEL_BASE_URL` 指向 `…/api/models/v1` 时自动推导 `…/api/models/dsh-runtime/effective`，其余不设 | 启动前拉取平台后端配置的 DSH 版本门禁与默认插件启停策略补丁（`bin/jx-sync-runtime-policy.mjs`），设 `JX_RUNTIME_POLICY_SYNC=0` 可关闭 |
| `JX_RUNTIME_POLICY_ENFORCE_MIN_VERSION` | 不设 | `1`：当本机 DSH 版本低于后端配置的最低兼容版本时阻止启动 |
| `JX_SKIP_PREFLIGHT` | 不设 | `1`：跳过启动前检查 |
| `JX_DSH_DRY_RUN` | 不设 | `1`：只打印最终命令，不启动 |
| `JX_WORKBENCH_LATENCY_MS` | `0` | 插件样板每次查台账故意等多少毫秒，只为演示「加载中」（补丁 80） |

## 配置补丁

DSH 的配置是一层层叠出来的，后面的层按行覆盖前面的：

1. profile 引用的各组合包的补丁；
2. profile 自己的 `cordis.patch.yml`；
3. `$DSH_HOME/cordis.patch.yml`（家目录层）；
4. 命令行 `--patch` 的文件，按命令行上的顺序。

写补丁的规则（都实测过）：

- 一行补丁写了 `config`，就把这一行原来的 `config` 整个换掉，不是按键合并。要保留的默认值也得照抄一遍。
- 只写 `disabled: true` 时，这一行原来的 `config` 保留。
- 可以写 `!!js`：`process.env.X`、`dshHomePath('…')` 都能用。变量没设时表达式的值是 `undefined`，所以要写上默认值。
- 补丁里的相对路径按补丁文件所在的位置解析。

**为什么放在 `--patch` 这一层。** 界面上改设置，写的是 profile 层。家目录层和命令行层排在它后面、优先级更高，和它们冲突的界面写入会被拒绝（`settings/rejected`），界面上弹「无法保存设置」；放在组合包层或 profile 层的设置，界面照样改得动。所以要锁住的设置一律放 `patches/`。家目录层也锁得住，但它在实例的状态目录里，随实例走，不适合放发行版的东西。`tests/settings-lock.mjs` 把同一组补丁分别放进四层，用界面同样的写入接口去改，打印一张表；加 `--check` 和入库的基线比，见「基线」。默认占 3180 端口，Web 端在跑时用 `--port` 换一个。

**我们自己插件的配置。** 字段要用 `.volatile()` 标过，设置界面才能改；挂在 `--patch` 层的行，整行都改不动，标了也没用。所以别在补丁里写用户该能改的默认值：品牌包曾经在补丁里设了默认语言，结果用户切换语言完全没反应。

### 每个补丁

每个文件的开头写着更细的原因，和什么时候可以去掉。

| 文件 | 改哪几行 | 做什么、为什么 |
|---|---|---|
| `10-model-route.yml` | `llm-pi-ai`、`agent-default-model`；关掉 `llm-deepseek`、`llm-deepseek-account` | 模型只走我们指定的 OpenAI 兼容地址：加一个提供方 `jiangxin`，地址取 `JX_MODEL_BASE_URL`，密钥取 `JX_MODEL_API_KEY`，新会话默认用它。关掉 DSH 自带的两条官方模型路由：它们默认连上游的模型接口（推理，外加定时拉模型列表），请求里还带匿名用户标识、会话日志和插件清单 |
| `15-default-workspace.yml` | `workspace-controller` | 默认工作区放进实例自己的目录。DSH 第一次用时会在系统「文稿」目录下建 `deepseek-harness/default-workspace` 并登记，这个位置不跟 `DSH_HOME` 走；在装了 DSH 桌面版的机器上，那正是用户自己那份 DSH 的工作区。这里把上级目录换成 `JX_DOCUMENTS_DIR`（默认 `$DSH_HOME/documents`）。路径里 `deepseek-harness` 那一段是上游写死的，改不了。默认工作区一旦登记就不再挪，改了这个补丁要清掉状态目录才生效 |
| `20-no-deepseek-upload.yml` | `session-log-deepseek`；关掉 `plugin-package-inventory-deepseek` | 不往上游传会话日志和插件清单。上游默认把会话日志（会话 ID、工作目录、到这一刻的全部事件）和已装插件清单，作为字段夹在发往官方模型路由的每个请求里。补丁 10 已经关了官方路由，这里再钉一次，防止以后有人重新打开路由时默认上传 |
| `30-no-telemetry.yml` | `session-telemetry-otel`；关掉 `desktop-product-telemetry`、`product-analytics` | 会话遥测钉成 `DISABLED`（上游默认在用户提交反馈后，把整段会话日志发往上游的收集端），导出地址改成本机不监听的端口；启动器另设 `DSH_TELEMETRY_MODE=DISABLED`。产品分析那两行上游只在 `desktop` profile 下打开，这里无条件关掉 |
| `40-no-deepseek-account.yml` | 关掉 `deepseek-account`、`ui-settings-account`、`ui-account-notifications` | 没有上游账号的登录和通知；侧栏底部直接是「设置」 |
| `50-no-web-tools.yml` | 关掉 `web-search-deepseek`、`web-deepseek-api`、`web-fetch-http`；`web` 清空 | 联网搜索默认走上游的接口，请求里带搜索词和用户最近一句提问的开头；网页抓取会在实例上直接访问模型给的任意网址。关掉以后这两个工具还在模型的工具列表里，调用返回 `WEB_PROVIDER_UNAVAILABLE`；要彻底去掉得重写各预设行，还没做 |
| `60-plugin-registry.yml` | `plugin-manager`、`ui-plugin-manager` | 插件管理器只用 `JX_NPM_REGISTRY`，清空后备的公共镜像；关掉插件页对公共 npm 源的测速。插件详情页读说明文档用的三个 CDN 地址写死在上游包里，配置只能缩成一家、不能清空，所以这一处关不掉 |
| `70-jx-brand-theme.yml` | 关掉 `ui-brand-official`；改写 `system-prompt`；插入 `jx-brand-theme` | 品牌包。由 `scripts/vendor-packages.sh` 从 `plugins/brand-theme/cordis.patch.yml` 生成，不要手改 |
| `72-no-dsh-dev-context.yml` | 关掉 `harness-dev-context` | 这一行会把上游的产品名和 DSH 的安装目录写进模型的上下文。DSH 的说明里写明，不想让模型知道这些时关掉它 |
| `74-no-session-log-setting.yml` | 关掉 `ui-settings-session-log` | 去掉设置里已经没有意义的「上传会话日志」开关（补丁 10、20 之后它只显示成锁定） |
| `76-jx-desktop-account.yml` | 插入 `jx-desktop-account` | 客户端侧栏底部的账号行（登录的人、工作空间、退出登录）。只在匠心客户端里显示：页面上有客户端的预加载给的账号接口才注册，Web 端和托管实例里什么都不做。由 `scripts/vendor-packages.sh` 从 `plugins/desktop-account/cordis.patch.yml` 生成，不要手改 |
| `77-jx-user-profile.yml` | 插入 `jx-user-profile` | 工作区侧栏「个人资料」整页面板：展示累计 Token、峰值、最长任务用时、连续天数、平台额度档位、精选作品、全年活动热力图与技能/推理洞察。由 `scripts/vendor-packages.sh` 从 `plugins/user-profile/cordis.patch.yml` 生成，不要手改 |
| `78-jx-context-insights.yml` | 插入 `jx-context-insights` | 工作区侧栏「上下文洞察」面板与单会话「上下文 / 编队」页签：结合并零外连净化自 `bowenliang123/dsh-context`，拆解上下文窗口组成、水位时间线与子代理编队树。由 `scripts/vendor-packages.sh` 从 `plugins/context-insights/cordis.patch.yml` 生成，不要手改 |
| `80-sample-jx-enterprise-workbench.yml` | 插入 `jx-enterprise-workbench` | 企业插件的样板，台账数据是假的。由 `scripts/vendor-packages.sh` 生成。正式发行前删掉这个文件，并从 `package.json` 里去掉 `@jx/enterprise-workbench` |
| `90-presets.yml` | 整行重写 `preset-standard`、`preset-ptc`、`preset-minimal`、`preset-cordis` | 会话预设里自动压缩的参数：`compaction` 分组下 `compaction-basic` 的配置写成余量 4096、触发比例 0.75、原样保留 5%，其余和上游的预设一样。上游的缺省按很长的上下文定，上下文短的模型不自动压缩，中文会话压完也降不下来。由 `scripts/gen-presets-patch.mjs` 从钉住的 DSH 自带的预设生成，不要手改，见下面「会话预设里的压缩参数」。排在最后：整行重写的这一份不该被别的补丁再盖掉 |

### 会话预设里的压缩参数

自动压缩的参数不在顶层。DSH 的 Web 组合把顶层的 `compaction-basic` 那一行停用了，起作用的是嵌在每个预设（`standard`、`ptc`、`minimal`、`cordis`）里、`compaction` 分组下的那一份。补丁按行 id 只找得到顶层的行和分组（`group: true`）里的子行，找不到预设插件列表里的行（实测：顶格按 id 改 `compaction-basic`，只落到停用的顶层那一行；往 `compaction` 分组里 `insert`，报找不到这个分组）；补丁写了 `config` 又是整行替换。所以只能把预设整行重写：从上游的预设文件读出整行，改嵌套的那一项，去掉 `name`，写成补丁 `patches/90-presets.yml`。

三个数，别的键照上游的缺省。设上下文长度为 W、请求的输出上限为 O，DSH 开始压缩的位置是 `floor(min(W × 触发比例, W − O − 余量))`，原样保留的最近一段是 `floor((W − O) × 保留比例)`，后者必须比前者小。

| 键 | 上游缺省 | 发行目录 | 为什么 |
|---|---|---|---|
| `headroomTokens`（留给摘要的余量） | 65536 | 4096 | 上游的缺省下，上下文 8.2 万及以下的模型算不出能用的压缩位置，自动压缩不启用，会话长满以后卡住。改成 4096 以后各种长度的模型都在七成半左右开始压缩。摘要的输出上限跟着它，也是 4096 |
| `thresholdRatio`（触发比例） | 0.8 | 0.75 | DSH 按 4 个字符一个 token 估新加的内容，中文实际是估算的两三倍；比例取低一点，给这个误差留余地 |
| `retainRatio`（原样保留的最近一段） | 0.16 | 0.05 | 这一段也按估算留，中文会话里实际是预算的两三倍。保留 16% 时压完还剩一大半，上下文 8.4 万到 12.8 万的模型压完仍高于压缩的位置，每一轮都多发两次摘要请求；收到 5% 以后压完明显下降 |

上下文 32000、输出上限 4096 时，开始压缩的位置是 23808 个 token（74.4%），原样保留 1395 个 token 的预算。

- **只写在一处。** 三个数在 `scripts/preset-rows.mjs` 的 `COMPACTION`。改了以后跑 `node distribution/scripts/gen-presets-patch.mjs` 重新生成补丁，再按「基线」更新合成配置的基线，托管实例的镜像重新构建。
- **托管实例。** 它在发行目录的补丁之后另叠一份 `standard`、`ptc`、`cordis` 三个预设（`apps/web/managed/presets.mjs` 生成，去掉装插件的两个工具），会盖掉 90 号补丁对这三个预设的改动，所以也从 `preset-rows.mjs` 取同样的参数。镜像的冒烟核对生成的 `presets.yml` 和运行中实例实际登记的每个预设。桌面端只在最后叠自己的 `zz-desktop-shell.yml`，不碰预设，跟着发行目录走。
- **检查。** `node distribution/scripts/gen-presets-patch.mjs --check`：入库的补丁和按钉住的 DSH 重新生成的一样。`node distribution/tests/compaction-check.mjs`：用假模型（汉字一个算一个 token）起实例，模型的上下文登记成 32000，中文会话每轮涨约 3%，看压缩在哪里开始、压完剩多少；现在是第一个请求占 33%，在 75.7% 那一轮之后压缩，只发一个摘要请求，压完 50%，没有请求超长。加 `--upstream` 看上游缺省的样子：一直不压缩，长到 88% 时请求超长，恢复用的摘要请求自己也超长，会话卡住。两项 CI 的 `distribution` 工作流都跑。
- **以后要整行改预设的别处**（比如补丁 50 说的把 `web_search`、`web_fetch` 从工具列表里去掉），也改在 `preset-rows.mjs` 和生成脚本里，不另写补丁去改同一行：两个补丁都整行改同一行，后叠的会把前一个盖掉。

## 外联

关掉上面这些以后，在不通外网的容器网络里做外联检查（`tests/egress/`）：DSH 实例在那组操作里只连我们指定的模型网关，外加一处，就是用户在插件页点开一个还没装的官方插件的详情时，去 CDN 读说明文档（请求里只有包名和版本）。浏览器一侧不连 DSH 以外的地址。

配置管不住全部外联：插件管理器的一部分操作、智能体执行的命令、用户自己接的 MCP 服务器都会出网，这些本来就是功能。所以部署时每个实例都要有网络层的出站策略，只放行模型网关（允许装插件的话，再加企业内部的 npm 源），DNS 也指向内部。

另外几条：

- Linux 上 DSH 的一个原生模块会调 Node 的诊断报告，诊断报告会对每个已连接的对端做同步的 DNS 反查，把客户端的 IP 交给 DNS 服务器，DNS 不通时还会卡住事件循环。启动器在 `NODE_OPTIONS` 里加的 `--report-exclude-network` 就是关这个的。
- 发往模型网关的请求带着 DSH 的 User-Agent（`deepseek-harness/<版本> (+…) dsh-profile/web`）和 OpenAI SDK 的 `x-stainless-*` 头（操作系统、CPU 架构、Node 版本），配置改不了。
- 关掉会话遥测以后，「提交反馈」的对话框仍然说提交内容会包括对话日志，提交后也显示感谢，其实没有发出去。要么去掉反馈入口，要么把遥测指向我们自己的收集端，还没定。

## 插件包怎么装进来

`scripts/vendor-packages.sh` 做四件事（要 pnpm 和 npm，会联网）：

1. 对 `packages/ui-kit` 和 `packages/plugin-build` 做检查；对 `plugins/brand-theme`、`plugins/desktop-account`、`plugins/enterprise-workbench` 做类型检查、单测、构建。
2. `pnpm pack` 成 tarball，放进 `vendor/`。
3. 改 `package.json` 的依赖指向这些 tarball；先把这几个包从 `node_modules` 和锁文件里拿掉，再 `npm install`。tarball 内容变了而版本号没变时，npm 会认为已经装好，既不重装也不刷新锁文件里的校验值（实测），所以要先拿掉。
4. 核对装出来的是真实目录、版本对得上，再把包里的 `cordis.patch.yml` 抄成 `patches/70-…`、`76-…`、`80-…`，插件行的 `name` 改成相对补丁文件的入口路径。

两条要紧的规则，都是实测踩出来的：

- **插件包的真实目录必须在发行目录的 `node_modules` 里。** `file:` 指向目录的依赖装出来是符号链接，包里的 `import '@deepseek-ai/…'` 会按真实路径往上找，报 `ERR_MODULE_NOT_FOUND`。所以用 tarball 装。
- **补丁里的插件行写相对补丁文件的入口路径，不写包名。** 按包名写的行（`name: '@jx/brand-theme'`），DSH 从 `$DSH_HOME/profiles/<名>/` 往上按 Node 的规则找包，不从 DSH 的安装目录找。状态目录不在发行目录里面时（桌面壳、容器、正式部署都是这样）就报 `ERR_MODULE_NOT_FOUND`，插件不加载，DSH 照常启动。写成包目录也不行：DSH 按 ES 模块导入，报 `ERR_UNSUPPORTED_DIR_IMPORT`。所以写 `'../node_modules/@jx/brand-theme/lib/index.js'`。

这样装的插件不出现在插件页里，用户关不掉，它的配置在设置界面上也改不动。另一种装法是 `dsh plugin --profile <名字> add <目录>`：装进的是某一个实例的状态目录，插件出现在插件页、用户能关，它的补丁在组合包层、界面改得动，只适合开发时试。

### tarball 为什么入库

`vendor/` 下的 tarball 和锁文件一起提交，`npm ci` 直接可用。锁文件给每个 tarball 记了完整性校验值（sha512），`npm ci` 会逐个核对。要是改成构建时现生成，打出来的 tarball 只要和锁文件里记的差一个字节，`npm ci` 就报完整性校验失败；每次都得先刷新锁文件，`npm ci` 也就不再是「按锁文件原样装」了。外联检查的镜像构建和桌面壳的 `runtime/` 同步，也都直接用这两样。

代价是 tarball 是 `plugins/` 源码的构建产物，两边可能对不上。所以改了 `plugins/` 下进发行目录的插件包（包括它的 README，README 也打进 tarball），或者改了 `packages/ui-kit`、`packages/plugin-build`，一定要重跑 `scripts/vendor-packages.sh`，把 tarball、`package.json`、锁文件和生成的补丁一起提交。源码不变时，包里的每个文件都是确定的：CSS 模块的类名哈希按包内的相对路径算（见 `packages/plugin-build/src/build-plugin.mjs`），打包时挂的 `scripts/pack-hooks.cjs` 把依赖表摆回源码的顺序。在 macOS（arm64）和 Linux（arm64、x64）上重打，解包后逐个文件相同；压缩出来的字节却随 Node 用的 zlib 变，官方构建的 Node 自带的 zlib 和系统的 zlib 压出来不一样，所以换台机器重打，tarball 不一定逐字节相同。`scripts/check-vendor.mjs` 先比字节，不同再解包逐个文件比，CI 的 `vendor` 工作流跑它。

## 启动前检查

`bin/jx-preflight.mjs`，大约半秒。

为什么要有：DSH 遇到版本对不上或找不到的插件，不报错，只把那一行停用、在标准错误里打一行告警，照常启动。品牌包被停用时，产品会带着 DSH 自己的品牌起来。而 `--dump-config` 既不导入插件、也不跑版本门禁，插件找不到或 `engines.dsh` 对不上时，合成配置里照样列出那一行，看不出问题。

查四样：

1. 装的 DSH 正好是 `package.json` 里钉的精确版本。
2. 其余依赖都装在 `node_modules` 里、是真实目录，版本和 tarball 文件名里的一致，`engines.dsh` 认这个 DSH。范围按「包含预发布版本」算，和 DSH 自己的算法一样（`0.2.x` 也认 `0.2.2-rc.5`），用的是 DSH 自己依赖的 `semver`。
3. 用一个临时的空状态目录，经启动器跑一次 `--dump-config`：退出码为 0，标准错误里没有停用插件的告警。
4. 补丁里用 `insert` 加的每个 `jx-` 开头的行，都在合成配置里、没有被停用；它的 `name` 是相对补丁文件的路径，指向的文件存在。

```bash
node bin/jx-preflight.mjs [--dist <发行目录>] [--profile <名字>] [--quiet]
```

退出码：0 通过，1 没通过，2 用法错误。启动器每次启动前自动跑，桌面壳打包前也跑；`JX_SKIP_PREFLIGHT=1` 跳过。

它不查补丁落空：补丁里改的行 id 上游已经没有了，DSH 不报错，启动前检查也照样通过。这件事靠「基线」里合成配置的对比。

## 版本号

产品版本号的规则见[协作约定](../docs/14-governance.md)第 7 节：`vYYYY.M.D`、`vYYYY.M.D-N`、`vYYYY.M.D-beta.N`，月和日不补零。在启动时注入：

```bash
JX_PRODUCT_VERSION=v2026.11.20 JX_PRODUCT_COMMIT=abc1234 apps/web/start.sh
```

启动器用 `^v[0-9]{4}\.([1-9]|1[0-2])\.([1-9]|[12][0-9]|3[01])(-([1-9][0-9]*|beta\.[1-9][0-9]*))?$` 校验，不合格就拒绝启动；没设时 `JX_PRODUCT_VERSION_LABEL` 是「本地开发」。导出给 DSH 进程的有 `JX_PRODUCT_VERSION`、`JX_PRODUCT_VERSION_LABEL`、`JX_PRODUCT_COMMIT`、`JX_DSH_VERSION`，补丁和我们的插件用 `!!js process.env.…` 读。变量名没用 `VITE_APP_VERSION` 这一类：DSH 的界面是预先构建好的，不在我们这里构建。

DSH 界面里原来的版本行（「设置 → 通用」底部的「当前版本：0.2.2-rc.5」）是构建时写死的字面量，配置改不了；品牌包按插槽 id（`settings.general.item` 里的 `current-version`）把这一行换成「匠心工业智能体平台 v…」和「基于 DSH 0.2.2-rc.5 构建」。

## 基线

升级 DSH 前后要对照的几样，入库成基线。每个脚本把结果重新生成一遍、和基线比，不一样就打印差异、以 1 退出；`--update` 用这次的结果覆盖基线。命令都在仓库根目录执行。合成配置与设置锁定两项 CI 的 `distribution` 工作流也跑，外联检查在 `egress` 工作流里跑（先跑 `run.sh`，再不带 `--run` 比）；品牌回归与反向代理验证还在本机跑。

| 基线 | 内容 | 重新生成并比较 | 要什么、多久 |
|---|---|---|---|
| `baselines/dump-config.patched.yml` | 经启动器叠上 `patches/*.yml` 以后的完整合成配置（profile `web`），每一行注明来自哪一层、被哪个补丁改过 | `node distribution/tests/dump-config-baseline.mjs` | 装好依赖；不到 1 秒 |
| `baselines/dump-config.upstream-rows.yml` | 不叠我们的补丁时，DSH 默认配置里被补丁改到的那些行。补丁写了 `config` 就整行替换，上游多出的键、改了的默认值只在这一份里看得出来；行 id 对不上时写「上游的默认配置里没有这一行」 | 同上，一起生成 | 同上 |
| `baselines/settings-lock.json` | 补丁放在四层里各自锁不锁得住：两次界面写入被接受还是被拒绝、错误码与说明、写入后生效的值、换 cookie 的应答 | `node distribution/tests/settings-lock.mjs --check` | 装好依赖；约 20 秒；默认占 3180，`--port` 换 |
| `baselines/brand-audit.json` | 品牌回归：文案审计（没盖掉的产品名应当是 0 条；每条带上游字样的文案盖住没有、上游原文的摘要），启动加载页、对话进行中、标签页标题三处靠内部结构的替换，各界面可见文字里剩下的上游产品名，插件样板的台账接口，桌面壳自检脚本按无障碍标签找的几个元素 | `node distribution/tests/brand-audit.mjs --check` | 装好依赖，仓库根 `pnpm install`，Playwright 的 Chromium（`pnpm --filter @jx/console exec playwright install chromium --only-shell`）；约 30 秒 |
| `tests/egress/baseline.json` | 外联检查两遍各自想连哪些地址、模型请求里多带了什么（只留集合，不留次数） | `node tests/egress/baseline.mjs --run` | Docker 和外联检查的镜像；约 2～3 分钟 |
| `apps/web/proxy-test/baseline.json` | 反向代理验证：边界请求的应答码、cookie 的属性、WebSocket、经代理的一轮对话 | `node apps/web/proxy-test/baseline.mjs --run` | Docker，复用外联检查的镜像；约 10 秒 |

基线里不放每次都变、或者不该公开的东西：本机路径换成 `<发行目录>`，时间、端口、令牌、cookie 的名字和值都不进去，请求的次数只留在每次运行自己的摘要里，文案只记上游原文的摘要（全文在 `.dev/brand-audit/copy-audit-full.json`）。这几个脚本起 DSH 时，`DSH_HOME`、`DSH_AGENTS_HOME`、`JX_DOCUMENTS_DIR`、`HOME`、`TMPDIR` 都指到临时目录或 `.dev/` 下它自己的目录。外联检查和反向代理验证要和这台机器上别人的同类检查分开时，用 `JX_EGRESS_IMAGE_REPO`、`JX_EGRESS_NAME_PREFIX`、`JX_WEBPROXY_NAME_PREFIX` 换掉镜像、容器和网络名的前缀（见各脚本开头）。

有差异时逐条归类：上游改的（预期的，记进升级记录）、要我们跟着改的（改补丁、改品牌包，改完再比）、可疑的（先查清楚，不要为了过检查去改基线）。都有了着落再 `--update`，和升级的改动一起提交。

脚本比不了、要人看的：`.dev/brand-audit/` 下的截图（启动加载页一闪而过，截图里没有；深色、英文界面要另外走一遍）；`upstream-rows` 里上游改了默认值的行，补丁要不要跟着改；外联检查「关之前」那一遍多出来的地址，是上游新加的外联。

## 升级 DSH

DSH 现在发的全是预发布版，节奏很快（2026-08 到 2026-11 三个月发了 41 个版本），近 400 个包统一版本号一起发。只跟 rc，一次只升到一条小版本线的最后一个 rc（什么时候升，见 [DSH 更新之后做什么](../docs/10-dsh-upgrade.md)第 3 节）。看上游发到了哪一版：在这个目录里 `npm view @deepseek-ai/dsh dist-tags`，`latest`、`next` 是 rc 线，`alpha` 是下一条线的预览版。

下面的命令都在仓库根目录执行。

1. **先在旧版本上对一遍基线**：「基线」一节的脚本都和基线一致，基线才是升级前的样子。不一致的先查清楚。
2. **读升级指南。** 新版本的包里，`docs/upgrade-guide/README.md` 是总表，每个条目一份 `guide.md`（分「Change」「Migration」两节）和中文的 `guide.zh.md`。目录名 `v<T>` 里的 T 是**升级前**的版本：`v0.2.2-rc.4` 下面写的是从 rc.4 升到下一版要改的。所以要读的是 `v<现在钉的版本>` 起、到目标版本的前一版为止的各节；没有破坏性变更的版本没有这一节。现在钉的版本那一节只在更新的包里才有。拿每个条目对 [docs/touchpoints.md](docs/touchpoints.md)。
   要对着源码看的（接触面清单里「摸出来的」「内部」那几项，源码补丁的检查），按标签浅克隆到仓库根下的 `upstream/dsh-ref`（不入库，约 250 MB）：`git clone --depth 1 --branch dsh-v<版本> <上游源码仓库> upstream/dsh-ref`，`<上游源码仓库>` 是 GitHub 上 `apps/desktop/scripts/upstream-churn.mjs` 里 `REPO` 写的那个仓库。
3. **改版本。** 改 `distribution/package.json` 里 `@deepseek-ai/dsh` 的精确版本，在 `distribution/` 里 `npm install --ignore-scripts` 刷新锁文件。要跟着改的地方由 `node distribution/scripts/check-dsh-version.mjs --list` 列出：根 `pnpm-workspace.yaml` 的 catalog（`@deepseek-ai/cordis`、`@deepseek-ai/schemastery` 跟着 DSH 声明的范围走），各插件包的 `engines.dsh` 与对等依赖，品牌包的钉住版本与首页夹具，桌面壳的单测，外联检查的镜像标签，设置锁定脚本的版本范围，几份说明里写的现行版本，版本矩阵里 DSH 那一项（`versions.json`）和 [docs/17-versions.md](../docs/17-versions.md) 的两张表。改完在仓库根 `pnpm install && pnpm run check`（第一步 `pnpm run versions:check` 核对版本矩阵），再跑 `distribution/scripts/vendor-packages.sh`。
4. `node distribution/scripts/check-dsh-version.mjs`：清单上每一处都和钉的版本一致；装好的 DSH 和品牌包的首页夹具、许可全文、照抄的 `personaPrefix`、插件构建工具的共享模块表也对得上。版本矩阵的核对只管矩阵里登记的来源和跟着写的几处，CI 的 `contracts` 工作流也跑它；这个脚本管清单上的全部地方和装好的 DSH 的内容，两边都查的几处（锁文件、catalog、`engines.dsh`）是有意重叠的。
5. `node distribution/bin/jx-preflight.mjs`。
6. `node distribution/tests/dump-config-baseline.mjs`，看合成配置的差异。补丁按行 id 命中，上游改了行 id 或默认值不报错，启动前检查也看不出来，只能靠这一步：`upstream-rows` 里出现「上游的默认配置里没有这一行」就是补丁落空；补丁写了 `config` 的行是整行替换，看上游有没有多出键、改了默认值。改了补丁就回到第 5 步。整行重写的会话预设（`patches/90-presets.yml`）不手改：`node distribution/scripts/gen-presets-patch.mjs --check` 不一致时，去掉 `--check` 重新生成，看清上游的预设变了什么（新的工具、改了的配置、多出的预设）；上游给 `compaction-basic` 写了自己的配置时，脚本会停下，先对一遍再定怎么合。再跑 `node distribution/tests/compaction-check.mjs`，压缩还是在 75% 上下开始、压完明显下降。
7. `node distribution/tests/settings-lock.mjs --check`：锁定的结果和升级前一样。脚本里临时建的测试用组合包写着 `engines.dsh: '>=0.2.2-rc.5 <0.3.0'`，升到 `0.3` 这条线或更新的线时，先把这个范围跟着改（第 4 步也查它认不认钉的版本）。
8. 外联检查：镜像标签第 3 步已经改过，`tests/egress/build-images.sh` 重建镜像，再 `node tests/egress/baseline.mjs --run`。「关之后」那一遍要符合 [tests/egress/README.md](../tests/egress/README.md) 的「期望」。
9. 反向代理：`node apps/web/proxy-test/baseline.mjs --run`。
10. 品牌与接触面：`node distribution/tests/brand-audit.mjs --check`，看 `distribution/.dev/brand-audit/` 下的截图；再照 [docs/touchpoints.md](docs/touchpoints.md) 第 4 节逐项核对，尤其是品牌包靠内部结构的那几处（见 `plugins/brand-theme/README.md`）以及独立宿主对 DSH 主题样式与控件原语的引用：`pnpm --filter @jx/platform check`、`pnpm --filter @jx/console e2e:channels`。
11. 托管工作区的过渡实现：`docker build -f apps/web/managed/Dockerfile -t <标签> .`，再照 `.github/workflows/workspace.yml` 里 `runtime` 那一节，在镜像里跑 `apps/web/managed/smoke.mjs`（`distribution/` 有改动的 PR，CI 也跑这一节）。它读 `@deepseek-ai/dsh-web-app` 的预设补丁、引用 `@deepseek-ai/dsh-llm-pi-ai` 的源码文件，上游改了这些，构建或冒烟就会失败。托管实例的 `host.yml` 照抄了 `@deepseek-ai/dsh-base` 的 `permission` 这一行，冒烟先核对两边一样，不一样就照上游改，见[接触面清单](docs/touchpoints.md)第 1 节。冒烟也核对会话预设的压缩参数：`presets.yml` 里的和运行中实例实际登记的，都是 `scripts/preset-rows.mjs` 里那三个数。
12. 桌面壳：`apps/desktop/` 下 `npm run runtime:install`、`npm test`、`npm run smoke`（本机的桌面端占着 3182 时，用 `JX_DESKTOP_PORT` 换一个）、平台模式的 `npm run smoke:platform`，再跑自检，重新打包。
13. 源码补丁：`bash apps/desktop/scripts/check-patches.sh`，对着第 2 步检出的新源码。
14. 差异都有了着落，各基线加 `--update` 覆盖，和版本、锁文件、tarball、生成的补丁一起提交。

## 本机状态

都在 `.dev/` 下，不入库：`.dev/home`（`DSH_HOME`）、`.dev/agents-home`（`DSH_AGENTS_HOME`）、`.dev/workspace`（Web 端 DSH 进程的工作目录）、`.dev/settings-lock/`（设置锁定验证的状态与结果）、`.dev/brand-audit/`（品牌回归的截图和文案全文）。重来一遍：停掉服务，删掉 `.dev/home`。
