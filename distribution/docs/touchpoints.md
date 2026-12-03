# 接触面

我们的代码直接碰到的 DSH 接口、配置行、环境变量和文件。DSH 改了这些地方，我们的东西就可能悄悄失效，所以升级 DSH 时照这份清单逐项核对。

以后直接引用 DSH 内部接口的代码要收进一个包（提议名 `dsh-compat`），其余的包只引用它，这份清单就是收的依据。现在分布在四处：发行目录、`plugins/` 下的插件包、独立前端宿主（`packages/platform/`、`packages/ui-kit/`、`apps/console/`）、桌面壳。

「性质」一栏：**公开**＝DSH 的文档或 README 里写了；**摸出来的**＝文档里没有，从源码、类型声明或 `--dump-config` 看来的；**内部**＝依赖 DSH 的实现细节，上游改了会悄悄失效，不报错。

## 1 发行目录

### 配置行和键

改了的，都在 `distribution/patches/`：

| 行 | 键 |
|---|---|
| `llm-pi-ai` | `providers.jiangxin.{displayName, api: openai-completions, baseURL, apiKeyEnv, compat.supportsDeveloperRole, compat.maxTokensField, models[].{id, name, contextWindow, maxTokens, reasoningEfforts}}` |
| `agent-default-model` | `provider`、`model` |
| `workspace-controller` | `documentsDirectory` |
| `session-log-deepseek` | `enabled`、`maxBytes` |
| `session-telemetry-otel` | `mode`、`shutdownTimeoutMillis`、`maxRequestBytes`、`exporter.url` |
| `plugin-manager` | `registry`、`fallbackRegistries` |
| `ui-plugin-manager` | `registryProbeEnabled`、`registryProbeTimeoutMs`、`registryProbeCacheTtlMs` |
| `web` | 整个 `config` 清空 |
| `system-prompt`（品牌包） | `includeHarnessIdentity`、`personaPrefix`（照抄 DSH 的 `web` 组合里的原文） |
| `preset-standard`、`preset-ptc`、`preset-minimal`、`preset-cordis`（补丁 90） | 整个 `config` 照抄 `@deepseek-ai/dsh-web-app` 的 `presets/*.patch.yml` 里插入的那一行（由 `scripts/gen-presets-patch.mjs` 生成），只改 `config.plugins` 里 `compaction` 分组下 `compaction-basic` 的 `config`：`headroomTokens`、`thresholdRatio`、`retainRatio`。哪几个预设、什么顺序，取自 `@deepseek-ai/dsh-web-app` 的 `package.json` 里 `dsh.bundle.patch` |
| 只关掉（`disabled: true`） | `llm-deepseek`、`llm-deepseek-account`、`plugin-package-inventory-deepseek`、`desktop-product-telemetry`、`product-analytics`、`deepseek-account`、`ui-settings-account`、`ui-account-notifications`、`web-search-deepseek`、`web-deepseek-api`、`web-fetch-http`、`harness-dev-context`、`ui-settings-session-log`、`ui-brand-official`（品牌包） |
| 插入（`insert`） | `jx-brand-theme`、`jx-desktop-account`、`jx-enterprise-workbench` |

读过、没改的：`plugin-manager.detailNpmFileSources`（不能为空列表）；各预设行里嵌套的 `tool-web`（`web_search`、`web_fetch` 还在工具列表里的原因）；`locale.preference`（品牌包推断语言是否被锁住时用）；顶层的 `compaction-basic`（Web 组合把它停用了，起作用的是预设里的那一份），它的配置键与缺省值见 `@deepseek-ai/dsh-compaction-basic` 的 `src/config.ts`，算开始压缩的位置的算式见同一个包的说明。

补丁按行 id 只找得到顶层的行和分组（`group: true`）里的子行，找不到预设 `config.plugins` 里的行（`@deepseek-ai/cordis-plugin-include` 的 `src/patch.ts`，摸出来的，实测过）。哪天上游能按 id 改预设里的某一项，补丁 90 就能缩成只改那一项。

托管实例另有两份补丁，由 `apps/web/managed/start.mjs` 经启动器的 `JX_EXTRA_PATCHES` 叠在上面这些之后：

| 行 | 怎么改 |
|---|---|
| 只关掉（`apps/web/managed/host.yml`） | `llm-pi-ai`、`agent-default-model`、`ui-settings-models`、`tool-plugin-manager`、`plugin-manager`、`ui-plugin-manager`、`mcp-manager` |
| 插入（同上） | `jx-workspace-models`（平台模型适配器） |
| `permission`（同上） | 整行照抄 `@deepseek-ai/dsh-base` 的 `cordis.patch.yml` 里的这一行（`presets` 下的三个预设）。写在这层补丁里，权限的默认值由平台固定，设置里改不了 |
| `preset-standard`、`preset-ptc`、`preset-cordis`（`managed/presets.yml`） | 构建镜像时由 `apps/web/managed/presets.mjs` 从 `@deepseek-ai/dsh-web-app` 的 `presets/*.patch.yml` 生成，去掉插件管理和插件市场两个工具；压缩的参数和补丁 90 一样，取自 `distribution/scripts/preset-rows.mjs`。这一份叠在补丁 90 之后，会盖掉它对这三个预设的改动 |

升级 DSH 时：托管镜像的冒烟（`apps/web/managed/smoke.mjs`）起实例之前，先核对 `host.yml` 里的 `permission` 和装好的 `@deepseek-ai/dsh-base` 里的一样，不一样就失败；这时照上游的新内容改 `host.yml` 的这一行，再看新出现的预设该不该给托管实例。冒烟也核对会话预设的压缩参数：起实例之前看 `presets.yml` 里的三个预设，起实例以后经 `agentPresets/read` 看每个预设实际登记的，都要是 `distribution/scripts/preset-rows.mjs` 里的那三个数。`mcp-manager` 这一行上游要是改了名，补丁里停用它的那一行对不上任何行，只留一条警告、不起作用，冒烟里「设置里没有 MCP 服务器的管理」那条会失败；这时照新名字改 `host.yml`。

### 环境变量

| 变量 | 谁设 | 作用 |
|---|---|---|
| `DSH_HOME`、`DSH_AGENTS_HOME` | 启动器 | 状态目录 |
| `DSH_TELEMETRY_MODE` | 启动器 | 会话遥测模式（补丁里也钉了） |
| `DSH_USER_AGENT_SUFFIX` | 没用 | 会被 `dsh` 启动器改写，借不上 |
| `DSH_WEB_URL` | DSH 设给会话 | 智能体看到的界面地址（`--public-url`） |
| `NODE_OPTIONS` | 启动器追加 | `--report-exclude-network` |
| `npm_config_registry`、`npm_config_update_notifier`、`NO_UPDATE_NOTIFIER` | 启动器 | npm、pnpm 的源和更新提示 |

### 命令行

`dsh --profile web`、`--patch <文件>`（可重复）、`--dump-config`、`--version`、`--host`、`--port`、`--no-open`、`--public-url`、`--trusted-host`（可重复）；`dsh plugin --profile <名字> add <目录>`（只在开发和设置锁定验证里用）。

### HTTP

| 接口 | 谁用 | 用途 |
|---|---|---|
| `GET /?token=…` | 设置锁定验证、桌面壳 | 用启动时打印的令牌换会话 cookie，回 `303` 到 `./` |
| `POST /api/agentPresets/list`、`POST /api/agentPresets/read` | 托管镜像的冒烟、压缩的行为检查 | 列出实例里的会话预设（`presets[].id`、`broken`），读出一个预设实际登记的插件列表（`args: {"agentPreset":"standard"}`，返回的 `content` 是带 `!!js` 的 YAML），核对压缩参数 |
| `POST /api/session/create`、`session/prompt`、`session/page` | 托管镜像的冒烟、压缩的行为检查 | 建会话、发话、翻会话页。压缩的行为检查按会话页里事件的 `seq` 认这一轮的 `turn/end`，`data.reason.kind` 为 `error` 时这一轮出错 |
| `POST /api/settings/mutate` | 设置锁定验证、托管镜像的冒烟 | 设置写入。请求体 `{"type":"client-request","rpcId":"…","method":"settings/mutate","payload":{"args":{"ns":"<行 id>","ops":[{"op":"set","path":["…"],"value":…}]}}}`；被拒时 `result.ok=false`、`error.code=settings/rejected` |
| `/api/remote.mux` | 反向代理配置 | 界面用的 WebSocket，代理要转发升级 |

### 文件

- `$DSH_HOME/cordis.patch.yml`（家目录层）。
- `$DSH_HOME/profiles/web/{cordis.yml, cordis.patch.yml, package.json, pnpm-workspace.yaml}`（profile 层，界面写这里）。
- `$DSH_HOME/storages/workspace.json`（登记的默认工作区，排查隔离问题时看）。
- `<documentsDirectory>/deepseek-harness/default-workspace`（DSH 建；中间那一段写死）。

## 2 插件包与独立前端宿主

`plugins/brand-theme/`、`plugins/desktop-account/`、`plugins/enterprise-workbench/`、不进发行目录的 `plugins/dev-tasks/`，以及管理端/认证页的独立宿主 `packages/platform/` 与 `apps/console/`。

### 宿主一半

| 包 | 接口、配置或文件 | 用在哪 | 性质 |
|---|---|---|---|
| `@deepseek-ai/dsh-host-webserver` | `ctx.webServer.register({ kind: 'exact', path, resource })` | 用同名路由顶掉站点图标与清单文件 | 公开；「精确路由先于静态文件匹配」是摸出来的 |
| 同上 | `ctx.webServer.tapIndex(fn)` | 改写首页 HTML | 公开 |
| 同上 | 事件 `webserver/index-inject`（`global`、`script`、`style` 三种项） | 版本信息、守标题的脚本、加载页样式 | 公开 |
| `@deepseek-ai/dsh-client-connection` | `ctx.connection.fetch.register({ path, methods, requestBody, fetch })` | 插件样板的台账接口、`@jx/mcp-apps`、`@jx/dev-tasks` | 公开（参数从类型声明摸来） |
| 同上 | `ctx.connection.rpc.handle` | 试过，rc.5 里不可用 | 公开 |
| `@deepseek-ai/dsh-system-prompt` | `ctx.systemPrompt.section({ name, order, text, interpolate })` | 模型的自我介绍 | 公开 |
| `@deepseek-ai/dsh-workspace` | `ctx.workspaceRegistry.list()`，用到实体的 `id`、`path`、`title`；经 `ctx.inject(['workspaceRegistry'], …)` 可选注入 | 「开发任务」插件取 DSH 已知的工作区，找里面的 `pm/tasks/` | 公开（README 写了用法）；类型是插件自己按 README 写的最小接口，没有引这个包 |
| `@deepseek-ai/dsh-mcp-client` | 一行 `transport: stdio`：`command`、`args`、`env`、`cwd`、`startupTimeoutMs`；子进程的环境先删掉名字含 KEY、PASSWORD、SECRET、TOKEN 的和 `DSH_` 开头的，再叠上 `env` | 插件导入器用 `--stdio` 放行的本机服务（「开发任务」的连接器） | 公开（README 与 `StdioConfig`） |
| `@deepseek-ai/schemastery` | `z.object(…)`、`.volatile()` | 两个包的配置结构 | 公开 |
| `package.json` 字段 | `engines.dsh`、`dsh.bundle.patch`、`dsh.client.platform`、`dsh.client.inject`、`exports["./client"]`、`exports["./assets/*"]` | 三个包 | 公开 |
| 同上 | `locale/zh.json`、`locale/en.json` 的 `meta.title`、`meta.description` | 插件页里显示的名称和说明 | 摸出来的 |

### 浏览器一半

| 包 | 接口 | 用在哪 | 性质 |
|---|---|---|---|
| `@deepseek-ai/dsh-client-ui-slots` | `ctx.slots.inject`、`ctx.slots.register({ name, id, order, priority, locale, inject })` | 所有插槽注册 | 公开 |
| 插槽名 | `sidebar.brand.mark`、`sidebar.brand.name`、`conversation.hero.brand.mark` | 侧栏、首页的标志和名称 | 公开 |
| 同上 | `settings.general.item`，id `language`（order 0）、`current-version`（order 100） | 设置里的语言行和版本行 | 插槽公开，id 摸出来的 |
| 同上 | `sidebar.panellist` 加 `main`（类型 `MainPanelId` 来自 `dsh-client-ui-layout`） | 插件样板的侧栏入口与整页面板 | 公开 |
| 同上 | `sidebar.footer.action`，插槽给的 `wide`（侧栏展开还是收起成窄栏） | 客户端的账号行（`@jx/desktop-account`），排在「设置」上面 | 公开；「DSH 自己不往这个插槽里放东西」是看出来的 |
| `@deepseek-ai/dsh-client-ui-theme` | `--dsw-alias-*`、`--dsw-elevation-prominent`、`--dsw-elevation-stroke-color`、`--dsw-specific-menu`、`--dsw-menu-backdrop-filter`、`--dsw-focus-ring-width` | 客户端账号行和它的菜单的颜色、投影、毛玻璃 | 变量名摸出来的 |
| `@deepseek-ai/dsh-client-ui-theme` | `ctx.theme.overrideTokens(source, tokens)`；18 个变量名（`--dsw-alias-*`、`--dsw-specific-*`） | 主题色 | 方法公开，变量名摸出来的 |
| `@deepseek-ai/dsh-client-locale` | `addLanguage`、`register`、`setLocale`、`getSnapshot`、`subscribe`；被覆盖的 11 个命名空间、48 个键 | 文案、语言 | 接口公开，键名摸出来的 |
| 同上 | 私有字段 `dicts` | 文案审计（只在开发时用） | 内部 |
| `@deepseek-ai/dsh-client-ui-settings` | `ctx.configForms.get(ns)` 的 `getSnapshot`、`subscribe`、`set`；命名空间 `locale`、字段 `preference` | 默认语言、语言是否被锁住 | 接口公开，名字来自源码 |
| `@deepseek-ai/dsh-client-ui-primitives` | `Button`、`Input`、`Checkbox`、`Switch`、`Pill`、`Tag`、`Menu`、`Modal`、`SegmentedTabs`、`SegmentedControl`、`StateDot`、`Tooltip`、`Toast` 与图标；独立宿主经 `packages/platform/src/standalone/dsh-primitives.ts` 从 `./src/*` 子路径按需引入，避开 `lib/index.js` 携带的 `shiki`/`katex` 重依赖 | DSH 插件与独立宿主（管理端、认证页） | 公开（共享模块；`./src/*` 子路径导出需升级时核对） |
| `@deepseek-ai/dsh-client-ui-theme` 静态样式表 | `./src/styles/{design-platform,base,corner-shape,focus,scrollbar}.css` 与 `body[data-ds-dark-theme]` 深色开关 | 独立宿主 `packages/platform/src/standalone/theme.css` | 摸出来的（升级 DSH 时核对样式路径与深色标记） |
| 客户端模块格式 | `window.__ModuleLoader__.load({ id, factory })`、`require.asset(…)`、共享模块表 | 插件构建脚本 `packages/plugin-build/src/build-plugin.mjs` | 公开（构建预设本身没发布） |
| 全局 | `__DSH_BOOT__.release.version` | 关于行里的 DSH 版本 | 公开 |
| `@deepseek-ai/dsh-client-ui-workspace` | `ctx.uiWorkspace.startSession(工作区 id, { prompt, whenDraftExists: 'replace' })`；经 `ctx.inject(['uiWorkspace'], …)` 可选注入 | 「开发任务」的「交给 Agent」：在仓库对应的工作区开新会话，提示词写进输入框 | 公开（README 写了参数）；类型是插件自己写的最小接口 |
| `@deepseek-ai/dsh-api-session-controller` | `ctx.remote.session.canOpenWorkspacePath()`、`openWorkspacePath({ path })`，返回带 `ok` 的结果；经 `ctx.inject(['remote'], …)` 可选注入 | 「开发任务」的「打开任务文件」：宿主能开就用系统默认的应用打开，不能开就复制路径 | 远程方法公开，用法是从 `dsh-client-ui-open-in-app` 的源码摸来的 |
| 工作区的标题 | DSH 建的默认工作区，存的标题固定是 `default-workspace`，界面上按语言显示成「默认工作区」 | 「开发任务」的仓库选择照这个规则显示 | 公开（`dsh-api-workspace-controller` 的 README） |
| 页面约定 | 接口地址相对 `document.baseURI` 拼 | 插件样板 | 摸出来的 |
| 内部结构 | 选择器 `[data-dsh-boot] > div > div:first-child`、`[data-chat-running] > span:last-child > span[aria-hidden]`；`document.title` 的写入；主题的 `corner-shape` 约定 | 加载页字样、对话进行中的图形、标签页标题、正圆 | 内部 |

## 3 桌面壳

`apps/desktop/`。只用公开的命令行、环境变量和启动协议，上游桌面壳的私有约定一个都没用。

### 进程和命令行

| 接触点 | 怎么用 | 从哪个版本起有 |
|---|---|---|
| 入口文件 | 发行目录 `node_modules/@deepseek-ai/dsh/package.json` 里 `bin.dsh` 指的文件（现在是 `lib/bin.js`） | 没有统计 |
| 运行方式 | Electron 的可执行文件，环境变量 `ELECTRON_RUN_AS_NODE=1`，Node 参数 `--expose-internals` | 上游桌面壳自己的做法 |
| `--profile web` | 用 `web` 这个 profile；`desktop` 被命令行拒绝 | 至少从 0.1.7-rc.2 |
| `--patch <文件>` | 叠发行目录的补丁和壳自己生成的补丁 | 至少从 0.1.7-rc.2 |
| `--host 127.0.0.1`、`--port 3182`、`--no-open` | 只听本机，固定端口，不自动开浏览器 | 至少从 0.1.7-rc.2 |
| 标准输出的就绪行 | `dsh web: http://127.0.0.1:<端口>/?token=<令牌>`，壳用 `^dsh web: (https?://\S+)\s*$` 匹配。上游把这一行定义成给上层程序看的就绪信号 | 至少从 0.1.7-rc.2 |
| 停止 | `SIGTERM`，10 秒没退再 `SIGKILL` | 没有统计 |
| 版本和许可 | 读 `node_modules/@deepseek-ai/dsh/package.json` 的 `version` 和同目录的 `LICENSE` | 包的固定内容 |
| 加载失败的告警 | 标准错误里的 `disabling profile plugin row "jx-…"`、`skipping profile bundle "@jx/…"`、`jx-… (…): failed to import`，壳当成启动失败 | 实测 |

### HTTP

| 接触点 | 怎么用 | 从哪个版本起有 |
|---|---|---|
| `GET /?token=<令牌>` | 回 `303` 和 `Set-Cookie`；cookie 名以 `dsh-auth-` 开头，带 `HttpOnly; SameSite=Strict` | 至少从 0.1.7-rc.2 |
| 带 cookie 的请求 | 之后的 HTTP 和 WebSocket 请求都由壳附上这个 cookie；不带的回 `401` | 至少从 0.1.7-rc.2 |
| `GET /` | 界面的首页 | 至少从 0.1.7-rc.2 |

### 环境变量（壳设给 DSH 的）

| 变量 | 值 | 从哪个版本起有 |
|---|---|---|
| `DSH_HOME` | `<状态目录>/dsh-home` | 至少从 0.1.7-rc.2 |
| `DSH_AGENTS_HOME` | `<状态目录>/agents-home` | 0.2.1-alpha.2 |
| `DSH_TELEMETRY_DISABLED` | `1` | 至少从 0.1.7-rc.2 |
| `DSH_TELEMETRY_MODE` | `DISABLED` | 没有统计 |
| `npm_config_registry` | 默认指向连不上的本机地址 | npm 的变量 |
| `npm_config_update_notifier`、`NO_UPDATE_NOTIFIER`、`NO_COLOR` | 关提示、关颜色 | 通用变量 |

另外从壳自己的环境里只传一份白名单：`HOME`、`USER`、`LOGNAME`、`SHELL`、`LANG`、`LC_ALL`、`LC_CTYPE`、`TMPDIR`、`TZ`、`__CF_USER_TEXT_ENCODING`、`PATH`（补上常见的系统路径），和发行目录约定的 `JX_` 变量。平台模式下壳还给 `JX_MODEL_BROKER`、`JX_MODEL_TICKET_FILE`，是给平台模型适配器读的，DSH 自己不读。

### 配置键与文件

- `workspace-controller` 这一行的 `config.documentsDirectory`：壳生成 `zz-desktop-shell.yml`，作为最后一个 `--patch` 传进去，指到状态目录下。
- 平台模式下同一个文件里还有：只关掉 `llm-pi-ai`、`agent-default-model`、`ui-settings-models` 三行，插入 `jx-workspace-models`（平台模型适配器，和托管实例同一份）。插入行的 `name` 写绝对路径，靠的是 DSH 读补丁时把插入行里的绝对路径和 `./`、`../` 开头的路径换成 file URL（`@deepseek-ai/dsh-app-boot` 的 `anchorInsertedPluginNames`，摸出来的）。适配器用到的 DSH 接口和托管实例一样：`@deepseek-ai/dsh-llm-pi-ai` 的 `PiAiAdapter` 和 `src/config.ts` 的 `resolveProfiles`（打进产物）、`@deepseek-ai/cordis` 的 `Service`、`agentDefaultModel` 服务、`ctx.llm.registerAdapter`（内部）。只能使用平台开放的模型这一条，靠适配器挂在两道瀑布上：`llm/stream`（每次模型调用都经过它；用了 `global`、`prepend` 两个选项；监听里的 `this` 是发起调用的模型服务，用它的 `providerRetryPolicy` 核对平台路由是不是适配器登记的那一份，登记失败时 `registerAdapter` 抛 `DUPLICATE_ADAPTER`）和 `agent/request-error`（挡下的调用不进重试）。
- 平台模式下登录以后重新载入界面，是因为界面的模型目录只在连接重置和 `llm/adapters-updated`、`llm/models-updated`、`settings/document-updated`、`credentials/*-updated` 这几个事件之后重新取（`@deepseek-ai/dsh-client-ui-model-selection`，摸出来的）。
- `$DSH_HOME`、`$DSH_AGENTS_HOME` 里的内容全由 DSH 自己管，壳只建目录，不读也不写里面的文件。

### 只在测试里依赖的

压缩的行为检查（`distribution/tests/compaction-check.mjs`）里的假模型，按最后一条用户消息里有没有 `acting as a compaction engine`（DSH 压缩指令的原文，`@deepseek-ai/dsh-compaction-basic` 的 `src/summarizer.ts`）认摘要请求；上游改了这句话，检查会报「一直没有压缩」，这时照新的原文改。会话的工作区要在 git 仓库以外：DSH 以最近的 `.git` 为项目根，把根上的 `AGENTS.md` 装进会话（`@deepseek-ai/dsh-agent-instructions`，`projectRootMarkers` 缺省 `['.git']`）。

自检的界面操作脚本（`apps/desktop/tests/steps/chat-roundtrip.js`）按界面文案和无障碍标签找元素：对话框里的「继续」、「选择模型」、「发送消息」、`[role="textbox"][contenteditable="true"]`。登录与账号行那一份（`apps/desktop/tests/steps/login-layer.js`）找的是对话框里的「继续」和侧栏的收起、展开按钮（`[data-sidebar-toggle]`，找不到再按无障碍标签「收起侧边栏」「打开侧边栏」）；账号行按插件自己的 `data-jx-account` 找。上游改了这些，脚本要跟着改，不影响应用本身。外联检查和反向代理验证的浏览器脚本也一样（输入框的无障碍名称、「继续」按钮、插件页的入口）。

### 有意没碰的

上游桌面壳的私有约定：`dshDesktop` 预加载桥、`<html data-platform>` 标记、`__DSH_*` 页面全局、`desktop` profile、私有宿主包、壳和宿主之间的进程间协议、`dsh-app://` 自定义协议。

## 4 升级时怎么核对

带基线的检查怎么跑、怎么比，见 [../README.md](../README.md) 的「基线」；升级的整个顺序见同一份说明的「升级 DSH」。

1. 命令行、就绪行、换 cookie、不带凭据得 401：`apps/desktop/` 下 `npm run smoke` 直接查。桌面端平台模式（三行还在、适配器加载得了、目录与对话走得通、只能使用平台开放的模型）：`npm run smoke:platform`；托管实例的同一组行为在 CI 的 `workspace` 工作流里由镜像冒烟查（`apps/web/managed/smoke.mjs`）。`--public-url`、`--trusted-host` 和 `/api/remote.mux` 的转发由反向代理验证查（`apps/web/proxy-test/`，对比基线）。
2. 配置行和键：合成配置的基线（`distribution/baselines/dump-config.*.yml`）。补丁写了 `config` 的行是整行替换，上游这一行多出的键、改了的默认值看 `dump-config.upstream-rows.yml`；补丁里的行 id 上游没有了，那份文件里会写明。整行抄来的会话预设（补丁 90）由 `distribution/scripts/gen-presets-patch.mjs --check` 核对，上游的预设变了就不一致，重新生成；压缩的效果由 `distribution/tests/compaction-check.mjs` 起实例走一遍。
3. `POST /api/settings/mutate` 和四层叠加的锁定效果：设置锁定验证，对比基线。
4. 插件包与独立宿主用到的接口、样式表和插槽：类型检查和 `pnpm run check` 能抓到一部分；文案键、三处内部选择器、标签页标题、插件样板的后端路由与整页面板，由品牌回归（`distribution/tests/brand-audit.mjs`，对比基线）在实例上走一遍；插槽 id 与独立宿主依赖的 DSH 主题样式与 `./src/*` 控件出口，还要跑 `pnpm --filter @jx/platform check`、`pnpm --filter @jx/console e2e:channels`，并看品牌回归的截图，方法见 `plugins/brand-theme/README.md` 的「升级 DSH 时」。客户端模块格式里的共享模块表和品牌包照抄的 `personaPrefix`，由 `distribution/scripts/check-dsh-version.mjs` 对着装好的 DSH 核。
5. 测试里按界面文字找元素的脚本：外联检查、反向代理验证的浏览器脚本在各自的检查里跑到；桌面壳自检脚本要找的几个元素，品牌回归先在浏览器里确认还在。
6. 默认工作区的位置、两个状态目录变量有没有生效：现在是跑完以后看目录确认的，还没有自动检查。
