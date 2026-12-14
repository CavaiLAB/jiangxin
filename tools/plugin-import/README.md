# 插件导入器

把社区通行的插件布局（`.claude-plugin/plugin.json`、`skills/<技能名>/SKILL.md`、`.mcp.json`）的插件目录，转成 DSH 能加载的东西：技能目录、一份配置补丁、一份导入报告。读插件、校验、渲染只用 Node 自带模块；补丁渲染好以后，用发行目录里 DSH 自己读补丁用的 YAML 解析器（`js-yaml`）读回来核对结构，所以要先在发行目录里装好依赖（`cd distribution && npm ci --ignore-scripts`），没装时导入报错、不落盘。

这是本机试用和自动化验证用的工具（已有）。样板插件和跑通的步骤见 [examples/plugins/](../../examples/plugins/README.md)。规则对着 DSH 0.2.2-rc.5 的源码定，升级 DSH 时要重新核对（各条的出处写在 `lib.mjs` 开头）。

## 用法

```bash
node tools/plugin-import/import.mjs --out distribution/.dev/imported \
  --url excalidraw=http://127.0.0.1:3001/mcp \
  --credential github=JX_GITHUB_MCP_TOKEN \
  examples/plugins/github examples/plugins/excalidraw

# 要令牌的服务：起 DSH 之前把令牌放进凭据库（见下文「凭据替身」）
JX_WEB_PORT=3181 JX_EXTRA_PATCHES="$PWD/distribution/.dev/imported/plugin-import.patch.yml" apps/web/start.sh
```

- `JX_EXTRA_PATCHES` 写绝对路径：`apps/web/start.sh` 先切到工作目录再启动，相对路径会找不到。多个补丁用冒号分隔。
- Web 端默认用 3180 端口，被占用时用 `JX_WEB_PORT` 换一个。

| 参数 | 作用 |
|---|---|
| `--out <目录>` | 必填。不存在就建；已存在时只能是空目录或上一次导入的输出，里面有别的东西就拒绝（不删别人的文件） |
| `--url <服务名>=<地址>` | 覆盖 `.mcp.json` 里这个服务的地址，自托管的服务用。可以写多次 |
| `--credential <服务名>=<引用名>` | 这个服务要令牌：请求头写成 `Authorization: Bearer ${credential:<引用名>}`，令牌由 DSH 的凭据库提供，不进补丁。引用名只能用字母、数字和下划线，不以数字打头。可以写多次 |
| `--mcp-apps <目录>` | 换一种写法：远程服务不各写一行 `dsh-mcp-client`，全部写进 [`@jx/mcp-apps`](../../plugins/mcp-apps/README.md) 那一行，由它向 DSH 登记、并在对话里显示服务带的界面。目录是构建好的 `@jx/mcp-apps`（要有 `lib/index.js`），本机试用时是 `distribution/.dev/plugins/mcp-apps`。不写就是缺省的写法，不依赖这个插件 |
| `--allow-domain <地址>` | 只在 `--mcp-apps` 方式下用：放开界面能加载内容、建立连接的外部地址，写进 `allowedDomains`（只管资源和连接两类）。格式 `协议://主机[:端口]`（https、http、wss、ws，主机可以带开头的 `*.`），结尾的斜杠去掉。可以写多次；不写就一个都不放 |
| `--allow-frame-domain <地址>` | 只在 `--mcp-apps` 方式下用：放开界面能嵌的子框地址，写进 `allowedFrameDomains`。放开的地址同时成了界面能导航去的地方，所以界面声明的 frame 域名真被放开时，那个界面只能显示、不能代调工具和读资源（导入时会警告一声）。写法同上，可以写多次；缺省为空 |
| `--allow-base-uri-domain <地址>` | 只在 `--mcp-apps` 方式下用：放开界面的 `<base>` 能指向的地址，写进 `allowedBaseUriDomains`。写法同上，可以写多次；缺省为空 |
| `--allow-app-tool <服务名>=<工具名>` | 只在 `--mcp-apps` 方式下用：这个服务同时给模型和界面的（visibility 含 model 和 app）、没声明 visibility 的工具，点名让界面调用，写进这个服务的 `appToolAllow`。声明成只给界面的不用点名，声明了却不含 app 的点名也没用。可以写多次 |
| `--deny-app-tool <服务名>=<工具名>` | 只在 `--mcp-apps` 方式下用：这个服务的这个工具界面一律调不动，写进这个服务的 `appToolDeny`，工具名写服务自己的名字，比声明和放行名单都优先。可以写多次 |
| `--stdio <服务名>` | 放行 `.mcp.json` 里这个用命令启动的本机服务（stdio），见下文「本机服务」。不点名的本机服务照旧跳过。可以写多次 |
| `--env <服务名>=<变量名>=<值>` | 只给 `--stdio` 放行的服务用：设一个环境变量，盖过 `.mcp.json` 里的同名变量。按前两个等号切，值里可以再有等号。可以写多次 |

所有插件一次导入：一个输出目录对应一份补丁。分几次导入、把几份补丁叠在一起，会插入同名的行，不支持。

输出目录里有三样，放行了本机服务时是四样：

| 文件 | 内容 |
|---|---|
| `skills/<技能名>/` | 技能原样复制，含参考文件（有符号链接的插件整个不导入，见下文） |
| `plugins/<插件名>/` | 只在用 `--stdio` 放行了本机服务时有：那个插件目录的拷贝，本机服务从这里起，见下文「本机服务」 |
| `plugin-import.patch.yml` | 配置补丁，交给 `JX_EXTRA_PATCHES`。只插入新行，见下文「补丁怎么写」 |
| `import-report.json` | 导入报告：每个插件导入了什么、跳过了什么和原因、警告、错误。请求头只列名字，不列值 |

校验没过时什么都不导入：输出目录里只留报告，上一次导入的技能和补丁也删掉，免得 DSH 拿到一半的东西。补丁的结构自检没过（见「补丁怎么写」）也算校验没过。退出码：0 导入成功；1 校验没过；2 用法错误。

## 导入什么、跳过什么

| 插件里的东西 | 怎么处理 |
|---|---|
| `.claude-plugin/plugin.json` | 校验，见下文。清单里自定义组件位置的字段（`skills`、`mcpServers`、`commands` 等）记进「跳过」，这一轮只认默认位置 |
| `skills/<技能名>/SKILL.md` 及同目录的文件 | 复制到输出目录的 `skills/` 下 |
| `.mcp.json` 里 `type: "http"` 的服务 | 写成一行 DSH 的远程服务（`@deepseek-ai/dsh-mcp-client`，`transport: streamable-http`） |
| `.mcp.json` 里 `type: "sse"` 的服务 | 跳过：DSH 只有 stdio 和 Streamable HTTP 两种传输 |
| `.mcp.json` 里用 `command` 启动的本机服务（stdio） | 缺省跳过；用 `--stdio <服务名>` 点名的，写成一行 `transport: stdio` 的 DSH 服务，见下文「本机服务」 |
| `.mcp.json` 里没写 `type`、或写了别的 `type` 的服务 | 跳过：判断不了传输方式 |
| `commands/`、`agents/`、`hooks/` | 跳过：DSH 不认这几种组件 |
| `skills/` 下散放的文件 | 跳过 |
| 符号链接：`.claude-plugin`、`plugin.json`、`.mcp.json`、`skills/` 本身、`skills/` 下的目录和文件 | 报错：导入器不跟进符号链接（用 lstat 判断） |

跳过的每一项都写进报告的 `skipped`，带原因。

## 校验

### 不可信的文字

从插件目录读来的任何文字（清单、`.mcp.json`、技能的 front matter、文件名）都当不可信：

- 带换行或控制字符（C0、DEL、C1、U+2028、U+2029）的直接报错、不生成补丁：清单的 `name`、`version`、`displayName`、`description`、`author`（含 `name`、`email`、`url`）、`license`；`.mcp.json` 的服务名、`url`、请求头的名字和值；`--credential` 的引用名、`--url` 的地址；技能的 `name`、`description`（描述两头的空白不算，YAML 的 `>` 折叠会在末尾带一个换行）；`skills/` 下的文件名和目录名。
- 进补丁的值一律写成 JSON 的双引号字符串（它也是合法的 YAML 双引号标量），另外把 DEL、C1、U+2028、U+2029、BOM 写成转义；值里有 `#`、`!!js`、冒号、引号、反斜杠都只是字符。补丁里的注释只放清洗过的单行（控制字符和换行换成空格，限长），值从不放进注释。
- 错误、警告和报告里引用这些文字时写成 JSON 字符串（引号、控制字符都转义，限长）；命令行的摘要再压成一行打印。
- JSON 解析出错时只说在第几个字符附近，不带出文件内容。

### 清单

- 错误：没有清单、不是合法的 JSON 对象；缺 `name`，或 `name` 不是小写字母、数字和短横线（短横线不打头、不结尾、不连用）；`version`、`description`、`displayName` 写了但不是非空字符串；`author` 既不是字符串也不是带 `name` 的对象；`license` 写了但不是字符串；上一节的换行和控制字符。
- 警告：缺 `version`、`description`、`displayName`、`author`、`license`（社区通行的布局里只有 `name` 必填）；`version` 不是 `x.y.z` 形式的语义化版本号。

### 技能

错误是 DSH 会丢掉这个技能的写法，加上导入器自己的两条要求（名字和目录名一致、描述不能全是空白）：

- front matter：第一行必须正好是 `---`（文件开头有 BOM 也不行），后面要有一行 `---` 收尾，中间是 YAML 映射，不能是空的。
- `name`：字符串，符合 DSH 的技能名规则 `^[a-z0-9]+(?:-[a-z0-9]+)*$`，并且和目录名一致。
- `description`：非空字符串（DSH 只要求非空，导入器另外拒绝全是空白的描述）。
- `disableModelInvocation`、`modelInvocable`、`userInvocable` 这三个驼峰写法：DSH 遇到就丢掉整个技能，要改成 `disable-model-invocation`、`user-invocable`。
- `disable-model-invocation`、`user-invocable` 写了就必须是布尔值（`true`/`false`、`yes`/`no`、`on`/`off`、`1`/`0`）。
- 和 DSH 自带的技能（`dsh-doc`、`office`、`office-docx`、`office-pptx`、`office-xlsx`）同名。重名时谁生效看所在的层（见下文），哪种结果都不是想要的，所以直接报错。升级 DSH 时要核对这张表。

警告：DSH 不用的字段（比如 `allowed-tools`、`version`，DSH 读进来但不用）；`whenToUse` 不是非空字符串、`metadata` 不是映射（DSH 会忽略）；描述超过 500 字（DSH 的技能目录只显示前 497 字）；`disable-model-invocation` 为真（模型看不到这个技能，只能由用户点名调用）。

front matter 用一个 YAML 子集解析：普通标量（按 YAML 1.2 的核心规则定类型）、单双引号、块标量、流式的 `[...]` 和 `{...}`、缩进的下一层。在这个子集里，解析结果和 DSH 用的 yaml 包一致，测试里逐条对照。比 DSH 严的地方：锚点和引用、标签、带引号的键、复杂的键、整个映射都缩进、文档结束标记 `...`，DSH 能读，导入器报「读不懂」，请改成简单的写法。普通标量里有「冒号加空格」或以冒号结尾，YAML 读不了、DSH 会丢掉技能，导入器也报错：整段加引号，或改用 `>` 块。

### 远程服务

- 服务名只能用字母、数字、下划线和短横线，最长 32 个字符（DSH 的规则）。模型看到的工具名是 `mcp__<服务名>__<工具名>`。
- 要有 `url`，只认 http 和 https，不能带用户名和密码，不能有占位符（自托管的服务用 `--url` 覆盖）。地址是 `example.com` 这类示例域名时警告。
- 请求头的名字要合规。值里有 `${...}` 占位符的：`Authorization` 配了 `--credential` 就换成凭据引用（警告一声），其余都是错误。导入器不转写占位符，因为 DSH 的模板只认 `${credential:<引用名>}` 这一种，别的写法会原样发出去。
- 带凭据的请求头（`Authorization`、`Proxy-Authorization`、`Cookie`、`X-Api-Key`、`Api-Key`、`X-Auth-Token`）在 `.mcp.json` 里写死了值：导入器不留这个值。`Authorization` 配了 `--credential` 就换成凭据引用（警告），否则是错误。补丁里不放令牌。
- `env`、`args`、`cwd` 对远程服务没用，警告后忽略；`oauth` 设置被忽略（DSH 没有 OAuth 流程），要令牌的服务用 `--credential`。
- 令牌要走明文 HTTP 发给本机以外的地址时警告。

### 几个插件一起导入

插件、技能、服务重名都是错误，导入器不改名。技能正文里写的是工具和技能的原名，悄悄改名会让技能指错东西。`--url`、`--credential` 指向不存在的服务也是错误。

### 本机服务

用命令启动的本机服务（`.mcp.json` 里写 `command`，`type` 是 `stdio` 或不写）由 DSH 起成子进程，经标准输入输出说话，不开端口。它会在本机执行插件里的程序，所以缺省不导入，要用 `--stdio <服务名>` 点名放行。规则：

- `command` 只认在 PATH 里找的程序名（`node`、`python3` 这类），不认路径和占位符。DSH 起子进程时按它继承的 PATH 找。
- `args` 里只认 `${CLAUDE_PLUGIN_ROOT}` 这一个占位符（社区通行布局的写法），只能写在参数开头、后面跟 `/` 和插件里的相对路径，不能用 `..` 跳出插件目录。导入时整个插件目录复制到输出目录的 `plugins/<插件名>/` 下，占位符换成这份拷贝的绝对路径；服务的工作目录（`cwd`）也固定是这份拷贝，`.mcp.json` 里写的 `cwd` 被忽略。
- 复制时跳过 `node_modules` 和以点开头的目录与文件（`.claude-plugin`、`.mcp.json` 除外）；遇到符号链接、名字带控制字符的文件，或者超过 2000 个文件、20 MiB，整次导入失败，不复制一半。
- 环境变量：`.mcp.json` 的 `env` 和 `--env` 的值都不能带换行、控制字符和 `${...}` 占位符；名字只能用字母、数字、下划线，不以数字打头，也不能是原型保留名；名字看起来像凭据的（含 `KEY`、`PASSW`、`SECRET`、`TOKEN`、`CREDENTIAL`、`PRIVATE`、`COOKIE`、`BEARER`、`OAUTH`、`SIGNING` 或独立词段 `PAT`/`PWD`/`PASS`/`CRED`/`AUTH`/`SESSION`/`SID`/`CERT`）、会改程序加载路径或流量出口的（`PATH`、`NODE_OPTIONS`、`DYLD_*`、`LD_*`、`PYTHON*`、`BASH_ENV`、`ZDOTDIR`、`GIT_SSH_COMMAND`、`OPENSSL_CONF`、`HTTP_PROXY` 等），以及 `DSH_` 开头（不分大小写，归 DSH 自己用）的都不收。注意 DSH 起子进程只清洗继承自父进程的环境变量，补丁里的 `env` 会直接叠给子进程，所以上述变量必须在导入时挡住。其余字符（引号、冒号、`#`、`!!js`、反斜杠、YAML 的各种记号）照原样写进双引号字符串，结构自检照旧把关。
- `--url`、`--credential` 不能指向本机服务。两种写法下本机服务都是每个一行 `dsh-mcp-client`（`@jx/mcp-apps` 只管远程服务）。
- 命令行摘要与 JSON 报告列出通过校验的环境变量名和实际值，便于导入前后核对配置。请仅把可显示的普通配置交给这两个入口。
- 导入器在 `plugins/` 写入含文件路径、大小及内容摘要的清单。下次导入先核对它，发现来源不明、额外文件、修改或符号链接会保留输出并要求换一个空目录。早期没有清单的输出也按此处理。

补丁里的一行长这样（路径是输出目录下的绝对路径）：

```yaml
    - id: imported-mcp-dev-tasks
      name: '@deepseek-ai/dsh-mcp-client'
      config:
        serverName: "dev-tasks"
        transport: stdio
        command: "node"
        args: ["<输出目录>/plugins/dev-tasks/src/connector/server.ts"]
        env:
          "JX_DEV_TASKS_REPOS": "<仓库目录>"
        cwd: "<输出目录>/plugins/dev-tasks"
        startupTimeoutMs: 20000
```

实测（2026-12-03，DSH 0.2.2-rc.5）：导入 `plugins/dev-tasks` 的连接器和技能，起 DSH 以后八个工具出现在模型的工具列表里，技能在技能目录里，假模型照 `MOCK_CALL` 调工具，任务文件照写。

## 补丁怎么写

问题是：Web 端的配置里，技能挂在各个预设下面（预设里有自己的 `customSkillDirs`），顶层的技能来源是停用的；要让导入的技能进技能目录、导入的服务进工具列表，又不能动 DSH 原有的行。

DSH 0.2.2-rc.5 的配置补丁有两种写法（`cordis-plugin-include` 的 `applyPatches`）：

- 按 `id` 改一行：整个 `config` 被替换。改预设的 `customSkillDirs` 就得把整个预设的配置抄一遍，DSH 一升级就对不上，还会盖掉别的补丁和用户在设置里改的东西。
- `insert`：不带目标时在根上追加新行；带目标的 `insert` 只能往分组里插，预设不是分组。

所以导入器只用不带目标的 `insert`，追加这几行，不改任何原有的行：

1. `imported-skills`：再加一个 `@deepseek-ai/dsh-skill-filesystem` 技能来源，`providerName: imported-plugins`，`includeDefaultRoots: false`（只看导入目录，不再扫一遍默认目录，免得 DSH 自带的技能重复出现），`customSkillDirs` 是输出目录下 `skills/` 的绝对路径。它挂在全局层，每个预设都看得到。DSH 的技能注册表按层找，近的层优先：预设里的同名技能会盖过导入的技能，导入的技能会盖过全局层原有的同名技能。这就是和自带技能重名要报错的原因。路径写绝对路径，是因为 `customSkillDirs` 里的相对路径按 DSH 进程的当前目录解析（Web 端是 `start.sh` 切过去的工作目录），不是按补丁文件或输出目录的位置。
2. 每个远程服务一行 `imported-mcp-<服务名>`：`@deepseek-ai/dsh-mcp-client`，`transport: streamable-http`、`url`、`headers`、`startupTimeoutMs: 20000`。要令牌的服务另外带 `inject: [credentials]` 和 `expandTemplates: true`，请求头 `Authorization: Bearer ${credential:<引用名>}` 在连接时才由凭据库展开。

3. `--mcp-apps` 方式下，第 2 条换成一行 `imported-mcp-apps`：`name` 是 `@jx/mcp-apps` 宿主入口相对补丁文件的路径（`../` 或 `./` 打头），`config.servers` 下每个服务一项（`url`、`headers`、`startupTimeoutMs`，有放行、禁止名单时带 `appToolAllow`、`appToolDeny`），外加 `allowedDomains`，放开了 frame、base-uri 地址时再带 `allowedFrameDomains`、`allowedBaseUriDomains`。不带 `inject`、`expandTemplates`：`@jx/mcp-apps` 自己注入凭据服务，把带 `${credential:<引用名>}` 的条目原样交给 DSH 的 MCP 管理器，由 DSH 展开。这种方式下服务名不能有连着的两个下划线、不能以下划线结尾（`@jx/mcp-apps` 的规则，不然工具名分不清是哪个服务的）。

**结构自检**：补丁先在内存里渲染，再用 DSH 读补丁用的解析器（发行目录里 `@deepseek-ai/dsh-app-boot` 依赖的 `js-yaml`，JSON_SCHEMA 加 `!!js` 标签，`!!js` 只读成标记、不求值）读回来，和计划逐项比：插入的行的 id 集合、每行的 `name` 和 `transport`，再比整个结构。对不上就报错、什么都不落盘。

行号用 `imported-` 打头，不用 `jx-`：发行目录的启动前检查（`distribution/bin/jx-preflight.mjs`）要求补丁里 `jx-` 开头的行指向发行目录里的入口文件，那是给我们自己打包的插件用的；导入器的行用的是 DSH 自带的包名（`--mcp-apps` 方式下是本机挂载的入口），和 DSH 原有的行一样不归那条检查管。

验证：叠上补丁前后各跑一次 `--dump-config`，按行比较。`examples/plugins/run-local.sh` 的 `config` 阶段自动做这件事（`examples/plugins/check-local.mjs config`），手动做是这样：

```bash
d=$(mktemp -d)
dump() { DSH_HOME="$d/home" DSH_AGENTS_HOME="$d/agents" JX_DOCUMENTS_DIR="$d/documents" \
  JX_EXTRA_PATCHES="$1" distribution/bin/jx-dsh --profile web --dump-config 2>/dev/null; }
dump "" >"$d/base.yml"
dump "$PWD/distribution/.dev/imported/plugin-import.patch.yml" >"$d/patched.yml"
diff "$d/base.yml" "$d/patched.yml"
```

实测（2026-12-02，DSH 0.2.2-rc.5，导入两个样板插件和假连接器）：原有的 204 行一行不差，只多出 `imported-skills` 和三行 `imported-mcp-*`，共 208 行；`preset-standard`、`preset-cordis` 原有的 `customSkillDirs` 都在；MCP 管理器那一行（用户在设置里加的服务存在那里）没变；叠补丁后 `--dump-config` 没有告警。起 DSH 后，两个导入的技能出现在模型拿到的技能目录里，服务的工具出现在工具列表里。

`--mcp-apps` 方式（导入 Excalidraw 的样板插件和假连接器）：原有的行一行不差，只多出 `imported-skills` 和 `imported-mcp-apps` 两行；`--dump-config` 把 `name` 解析成了入口的绝对地址，没有告警。`examples/plugins/run-local.sh` 的 mcp-app 阶段自动检查（`examples/plugins/check-mcp-app.mjs config`）。

## 凭据替身

要令牌的服务，补丁里只有凭据引用。令牌本身由 `put-credential.mjs` 放进这个 DSH 实例的凭据库：

```bash
# 令牌只从环境变量读，不接受命令行参数（命令行会进 shell 历史和进程列表），也不打印
JX_PUT_VALUE="<令牌>" node tools/plugin-import/put-credential.mjs \
  --home distribution/.dev/home --ref JX_MOCK_CONNECTOR_TOKEN --from-env JX_PUT_VALUE
node tools/plugin-import/put-credential.mjs --home distribution/.dev/home --ref JX_MOCK_CONNECTOR_TOKEN --unset
```

- 写的是 `<DSH_HOME>/.credentials.yaml`：DSH 本地凭据库（`@deepseek-ai/dsh-credentials-local`）的文件，`version: 1`，令牌按引用名放在 `refs` 下。文件权限必须是 600，否则 DSH 拒绝加载，脚本也拒绝写。
- DSH 自己也往这个文件里写东西（比如 Web 端会话的签名密钥，在 `records` 下）。脚本只改 `refs` 下的这一项，其余内容和注释原样保留；用 DSH 依赖的同一个 yaml 包读写，照 DSH 的做法先拿 `<文件>.lock` 写锁，再写临时文件、改名替换。拿锁的进程已经不在时接过锁。
- `--home` 缺省取环境变量 `DSH_HOME`，再缺省是 `distribution/.dev/home`；拒绝写 `~/.dsh`（那是这台机器上用户自己那份 DSH 的状态）。要先在发行目录里装好依赖。
- DSH 运行时也能直接写：DSH 监视这个文件，改动约 0.1 秒后生效，引用它的服务用新值重连，不用重启（实测）。
- 凭据库里没有这个引用名时，DSH 会依次退到它启动时的环境变量（同名变量）、启动目录下的 `.env`、`<DSH_HOME>/.env`。所以不要用和引用名同名的环境变量把令牌交给 DSH 进程，不然「凭据库里没有」的情况试不出来；`run-local.sh` 启动 DSH 时把这几个变量都去掉了。

这是替身：令牌由谁取、怎么交给 DSH，平台另有设计，不在这里。

凭据库里没有令牌时 DSH 怎么做（实测，DSH 0.2.2-rc.5）：引用它的服务进入等凭据的状态，不去连，服务端一个请求都收不到，它的工具不出现在工具列表里，其余技能和服务照常；运行中放进令牌就连。令牌错了，服务端回 401，DSH 按 0.5、1、2、4 秒……退避重连，工具一直不出现；换回对的令牌，下一次重连就连上。这几种状态 DSH 的日志里都不打印；这些行又不归设置页的 MCP 管理器管（见「已知的限制」），设置页里也看不到它们的状态。

## 已知的限制

- 导入的服务是配置里独立的行，不归 DSH 设置页里的 MCP 管理器管：设置页里看不到，也停不了。要停，去掉补丁重启。这些行也不经管理器查重，用户在设置页里加一个同名的服务，工具名会撞上，请避开导入的服务名。`--mcp-apps` 方式下服务经 `ctx.mcpManager.register` 登记，设置页里显示成什么样、能不能停，没有核对。
- 只导入技能、Streamable HTTP 的远程服务和用 `--stdio` 点名的本机服务；命令、子智能体、钩子、没点名的本机服务、SSE 服务都跳过。本机服务要求这台机器上有它的命令（`node` 等），桌面端的安装包里不带 Node。
- 每个输出目录一份补丁，所有插件一次导入。
- 技能的 front matter 只认一个 YAML 子集，比 DSH 严，见上文。

## 测试

```bash
node --test tools/plugin-import/test/
```

覆盖 front matter 解析（和 DSH 用的 yaml 包逐条对照）、清单、技能、`.mcp.json` 的各条规则、重名、补丁的结构（用 DSH 的 yaml 包读回来）、`--mcp-apps` 方式（只写一行、凭据模板原样、三个允许名单和放行、禁止名单的校验、服务名规则、入口路径、报告）、不可信的文字（上面列的每个字段各喂一次带换行、`!!js`、`#`、引号、反斜杠的值，两种写法下都要么报错、要么读回来的结构和计划一样）、结构自检（补丁被改过、混进 `!!js` 就报错）、不跟进符号链接、解析出错不带出文件内容、命令行（导入仓库里的样板插件、两种写法、失败只留报告、不碰别人的目录、用法错误）和凭据替身（权限、保留别的内容、锁、拒绝写 `~/.dsh`）；本机服务一组在 `test/stdio.test.mjs`：缺省跳过与点名放行、各种写错的写法、复制插件目录、`--env` 喂带引号冒号 `#` `!!js` 和各种 YAML 记号的值（读回来一字不差）与带换行和控制字符的值（报错），以及命令行导入「开发任务」插件后照补丁真起一次服务。要用 DSH 的解析器的几条在发行目录没装依赖时跳过。
