# @jx/dev-tasks：开发任务

在 DSH 里管开发任务的插件。任务就是工作区仓库里 `pm/tasks/<编号>.md` 的文件（格式见仓库的 [pm/README.md](../../pm/README.md)），不另存数据、不要后端；人、命令行（`tools/pm.py`）、编码代理和这个插件改的是同一份文件。匠心（`JX-…`，规则照 `tools/pm.py`）和 Kun（`S1-…`，规则照 Kun 的 `scripts/pm.py`）的任务都认。

这个目录同时是两样东西（已有）：

| 是什么 | 在哪 | 怎么装 |
|---|---|---|
| DSH 插件（宿主一半加浏览器一半）：侧栏入口「开发任务」和整页看板 | `src/index.ts`、`src/client/`，`cordis.patch.yml` | `pnpm run dev:plugin -- plugins/dev-tasks`；不进发行目录 |
| 社区通行布局的插件：一个本机连接器（MCP 服务）加一个技能 | `.claude-plugin/plugin.json`、`.mcp.json`、`src/connector/`、`skills/dev-task/SKILL.md` | [插件导入器](../../tools/plugin-import/README.md)，`--stdio dev-tasks` |

两样共用 `src/core/`（读写任务文件，纯函数，浏览器也用）和 `src/node/`（读写目录，带路径安全）。

## 页面

- 标题行：仓库选择（DSH 已知的工作区，没有任务目录的标出来）、刷新、新建任务。匠心新建时须选择工作线（0–11），0 也要手动选择。Kun 的波次为 0–4，缺省取 1。
- 搜索（编号或标题）和三个筛选：领域、优先级、认领人（含「没人认领」）。
- 五列看板：待办、进行中、评审中、阻塞、已完成。已完成按更新日期只显示最近 10 个，列头的数是全部。列内按优先级、更新日期、编号排。
- 点卡片开详情抽屉：状态下拉、优先级、领域、类型、字段、背景、验收（可以勾）、进度日志、别的节；底部是「交给 Agent」「认领 / 放弃认领」「写一条进度」「打开任务文件」，路径旁边能复制。
- 写入要署名：第一次写时请人填，记在这台浏览器里；插件配置里的 `actor` 是缺省的署名。署名的规矩和 `pm.py` 一样（不空、不是 someone、没有空白和全角冒号），另外不能有双引号、反斜杠、零宽与双向控制字符。
- 每次改动带着读到的版本；任务文件在别处被改过时不写，提示刷新并重读。
- 读取中、出错（能重试）、没有工作区、工作区里没有任务目录、没有任务、有读不了的文件，几种状态都有。中英文两套文案，深浅色跟 DSH。页面根元素和抽屉、弹窗都带 `jx-surface`。

「交给 Agent」调 DSH 的 `uiWorkspace.startSession(工作区 id, { prompt })`，在这个仓库的工作区里开一个新会话，提示词写进输入框（不自动发送）：任务文件路径、标题、状态、背景、验收和进度日志都在带起止标记的数据块里，每一行带 `│` 前缀。草稿说明这些文字来自任务编写者，需要联网、读取仓库以外的文件或任何密钥、推送时先向用户确认。插件配置里另列的目录不是 DSH 的工作区，会话开在默认工作区，界面上说明。

「打开任务文件」调 DSH 的 `session.openWorkspacePath`，宿主能开就用系统默认的应用打开；不能开（远程的 Web 端等）就复制路径。

## 宿主接口

精确路径的同源路由（`ctx.connection.fetch.register`），自带登录校验，只有实例的主人能访问。地址见 `src/shared/protocol.ts`：

| 地址 | 方法 | 做什么 |
|---|---|---|
| `/api/jx-dev-tasks/repos` | GET | 仓库列表和缺省署名 |
| `/api/jx-dev-tasks/tasks` | POST | 列出一个仓库的任务和读不了的文件 |
| `/api/jx-dev-tasks/task` | POST | 一个任务的详情 |
| `/api/jx-dev-tasks/change` | POST | 改状态、认领、写进度、勾验收 |
| `/api/jx-dev-tasks/create` | POST | 新建任务 |

仓库从 DSH 的工作区登记表来（`ctx.workspaceRegistry.list()`），有 `pm/tasks/` 的才能管；插件配置的 `extraRepos` 可以再列几个绝对路径。

安全上（宿主接口和连接器一样）：

- 只碰 `<仓库>/pm/tasks/<编号>.md`。编号先按格式校验（只有大写字母、数字、短横线），再按仓库的方言校验。
- 打开仓库时记录仓库根、`pm` 和 `pm/tasks` 的设备号、inode 与真实路径。列目录、读任务及落盘前后逐级复核，发现变化即报冲突，并尽力按文件身份清理本次写入。Node 的路径操作与目录检查不能原子执行，其他进程能同时改名目录时仍有竞态，清理也可能找不回已移走的文件。本机仅对可信工作区开放。
- 列表只打开普通任务文件。任务和方言脚本均以 `O_NOFOLLOW | O_NONBLOCK` 打开，再通过文件句柄确认类型。
- 写入先写同目录下的临时文件（`O_EXCL`）再改名；改写时沿用原文件权限，改名前再核对内容和权限。新建用硬链接落位，编号被占就取下一个，不会盖掉别人刚建的任务。
- 请求体边读边计数，最多 64 KiB，必须是 JSON 对象；任务文件限 256 KiB，必须是 UTF-8。
- 回给页面的错误是写好的短句，不带系统错误原文和路径；意外的错误只回「出了点问题」，细节进 DSH 的日志。

## 读写任务文件的规则

照 `tools/pm.py`（Kun 照 `scripts/pm.py`）：

- 头部按 `pm.py` 的简易 YAML 读；正文按 `## ` 分节，只认「背景」「验收」「进度日志」三节的名字，别的节原样显示。
- 改状态、认领、写进度等同 `pm.py set`：只换 `status:`、`owner: "…"`、`updated:` 这几行，日志接在「进度日志」末尾（是最后一节时和 `pm.py` 一字不差），其余字节原样保留。勾验收只换方括号里那一个字符，另外同步 `updated`、写一条日志。
- 新建等同 `pm.py add`：同组（匠心按领域，Kun 按阶段加领域）最大序号加一；文件格式一样，另外能直接给背景和验收条目。可能被 YAML 当成布尔值、数字或日期的标题用引号保存；署名、标题和正文检查可打印字符，对应文档不接受结尾冒号。依赖要是仓库里已有的任务，对应文档要是仓库里存在的路径或钉住提交的地址。
- 匠心的仓库另外拦 `pm.py validate` 拦的两样：本机路径、像裁定编号的写法。Kun 的禁用词检查不搬进这里，靠 Kun 的 `validate`。
- 认不出是哪一边的仓库（没有那两份脚本、编号也猜不出）：能看能改，不能新建。

## 连接器与技能

连接器是一个走 stdio 的 MCP 服务（`src/connector/server.ts`），只用 Node 自带模块，Node 直接跑这个 `.ts` 文件（类型擦除，要 Node 22.18 以上）。八个工具：

| 工具 | 做什么 |
|---|---|
| `list_repos` | 能管的仓库 |
| `list_tasks` | 列任务，按状态、领域、优先级、认领人、关键字筛 |
| `get_task` | 一个任务的全部内容（不带宿主上的绝对路径） |
| `create_task` | 新建任务，匠心须提供整数 `wave`（0–11），Kun 缺省为 1 |
| `set_status` | 改状态 |
| `claim_task` | 认领、转给别人、放弃认领 |
| `log_progress` | 追加一条进度日志 |
| `check_item` | 勾上或取消一条验收 |

管哪些仓库：环境变量 `JX_DEV_TASKS_REPOS`，用系统的路径分隔符隔开（macOS、Linux 是冒号），目录里本身有冒号时写成 JSON 数组；没设时用当前目录（要有 `pm/tasks/`）。入参先按工具的 schema 校验（多余的键、类型不对都拒），再按任务看板的规矩校验。一次处理一条消息，写文件的工具不并发。

技能 `skills/dev-task/SKILL.md` 教 Agent 照仓库的规矩做一个任务：读任务文件、认领、照验收做、逐条勾验收、写进度日志、提交信息带任务编号、置 review；推送、开 PR、合并要人发话才做。有连接器的工具就用工具，没有就用 `python3 tools/pm.py`。

为什么走 stdio：不开端口、不监听任何地址，只和起它的 DSH 经管道说话，不用另做认证；社区通行布局里本机服务都是这么写的，别的 Agent 运行时也能直接用。代价是每个 DSH 实例多一个 Node 子进程，并且这台机器上要有 `node`。

## 在本机试

```bash
pnpm --filter @jx/dev-tasks check
```

装进本机实例（假模型，不联网），连接器和技能一起：

```bash
state="$PWD/.dev/plugin-dev"
node tools/plugin-import/import.mjs --out "$state/imported" --stdio dev-tasks \
  --env "dev-tasks=JX_DEV_TASKS_REPOS=<要管的仓库目录>" plugins/dev-tasks
JX_EXTRA_PATCHES="$state/imported/plugin-import.patch.yml" pnpm run dev:plugin -- plugins/dev-tasks
```

打开打印的地址，侧栏点「开发任务」。页面只认 DSH 的工作区：要管的仓库先在侧栏添加成工作区，或者写进插件配置的 `extraRepos`。试写入时用仓库的拷贝，别直接改真实的任务文件。停：`pnpm run dev:plugin:stop`。

在对话里让假模型调连接器（每行一个调用）：

```text
MOCK_CALL skill {"name":"dev-task"}
MOCK_CALL mcp__dev-tasks__list_tasks {"status":"doing"}
```

## 测试

`node --test` 跑 `tests/*.test.ts`，Vitest（jsdom）跑 `tests/*.test.tsx`：

- `taskfile.test.ts`：读、改、新建与 `pm.py` 一致，改动只碰该碰的字节；本仓库全部任务文件都能读出。
- `repo.test.ts`：路径安全（坏编号、越界、符号链接）、原子写入、版本冲突；本仓库全部任务文件读出再写回字节不变；在全部任务文件的拷贝上改状态、认领、写进度、勾验收、新建以后 `python3 tools/pm.py validate` 仍然通过；设了 `JX_KUN_ROOT`（Kun 的检出）时读出 Kun 的全部任务文件（只读）。
- `api.test.ts`：宿主接口走通一遍，越界、坏编号、符号链接、不认识的仓库、坏请求体都只回短句。
- `connector.test.ts`：每个工具一条，入参校验，协议握手，经 stdio 真起一次子进程。
- `boundaries.test.ts`：256 KiB 空白的限时回归、普通文件与目录身份、权限、草稿的数据边界，以及两种 Python 解析路径的真实 validate/build。
- `board.test.ts`：看板分列、排序、筛选，接口客户端。
- `page.test.tsx`：看板、筛选、几种状态、详情抽屉里的操作、交给 Agent 的提示词、署名、新建、英文界面。

## 还没有的

- 不进发行目录；托管实例里仓库从哪来、连接器怎么起，都还没定。
- 不做多人共享和实时刷新：别处改了任务文件，点「刷新」才看得到（改动时有版本核对，不会盖掉别人的改动）。
- 「打开任务文件」只在宿主能打开本机路径时可用。
