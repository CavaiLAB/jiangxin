# 匠心任务看板

本仓库的任务放在根目录的 `pm/tasks/`，一个任务一个 Markdown 文件；看板页和进度表由 `tools/pm.py` 从任务文件生成。人和编码代理用同一套命令。格式和命令照 Kun 的任务看板，在两个仓库之间切换不用学两套，差别见第 8 节。

## 1 为什么这么做

- 任务跟代码走（[协作约定](../docs/14-governance.md)第 4 节）：一次提交同时改代码、文档和任务状态，评审时一起看，以后追得回去。
- 编码代理擅长读写文件、跑命令，任务就做成文件和命令，不另开网页后台。
- 看板是静态页面，数据内嵌在页面里，不要服务器和账号，本机生成以后直接打开。
- 进度从任务状态算出来，不手填，不会和实际脱节。
- 生成物不进 git：它们汇总全部任务，要是随 PR 提交，任何两个改了任务的 PR 都会在它们上冲突。

## 2 目录

```text
pm/
  README.md        本文
  tasks/           任务文件，一个任务一个文件：<id>.md
  _template.html   看板模板（改样式在这里）
  index.html       生成，不进 git：看板页面（数据已内嵌，可离线打开）
  tasks.json       生成，不进 git：任务数据
  STATUS.md        生成，不进 git：进度概览
tools/
  pm.py            校验 / 生成 / 新建 / 改状态，只要 Python 3
.github/workflows/
  pm.yml           改到任务文件、docs/ 或 tools/pm.py 时校验任务文件，并确认看板能生成
```

命令放在 `tools/`：本仓库根上的工具都放这里，没有 Kun 那样的 `scripts/` 目录。`tools/pm.py` 和 `pm/_template.html` 是从 Kun 的同名文件移过来改的，文件头写着来源和原作的许可声明。

## 3 一个任务长什么样

文件名就是任务编号。下面以 `pm/tasks/JX-ADM-003.md` 为例：

```markdown
---
id: JX-ADM-003
title: 找回密码
status: todo            # todo | doing | review | done | blocked
stage: MX               # 里程碑 M0–M8；文档没写明对到哪个里程碑的写 MX
area: ADM               # 领域，见第 4 节
wave: 6                 # 路线第 2.2 节的工作线 0–11
priority: P0            # P0 | P1 | P2
type: feature           # feature | fix | doc | infra | test
owner: ""               # 认领人：人名或代理名；没认领写 ""
estimate: 3d            # 粗估：0.5d / 1d / 2d / 3d / 5d / 8d
depends: []             # 前置任务，必须是本仓库里真实存在的任务
refs:                   # 对应的文档位置，# 后面写小节号
  - docs/13-roadmap.md#2.4
updated: 2026-12-02
---

## 背景
做什么、为什么，指到文档的哪一节。

## 验收
- [ ] 可以逐条勾选的条目

## 进度日志
- 2026-12-02 claude：创建任务
```

头部字段、状态取值和进度日志的写法与 Kun 的一样；`stage`、`wave`、`area` 的取值是匠心自己的，见第 4 节。标题不要以 `@`、反引号开头，标题里不要出现「空格加 `#`」，否则头部读不对。

## 4 编号、领域、里程碑与工作线

编号写成 `JX-<领域>-<三位序号>`，比如 `JX-ADM-003`。它和 Kun 的 `S<阶段>-<领域>-<三位序号>` 同构，只是首段固定是 `JX`：两边的编号不会撞，汇总时看前缀就知道是哪个仓库的。Kun 把阶段写进编号；匠心不写，因为工作线怎么对到里程碑上还没有定（[路线](../docs/13-roadmap.md)第 2.3 节末），任务换了里程碑，编号也不变，提交里引用的编号不会失效。新任务的序号由 `pm.py add` 按领域取下一个。

领域按代码所在的地方分。同一时间一个领域只交给一个人或一个代理，`owner` 就是锁，两个代理不要同时碰同一个领域：

| 代码 | 领域 | 主要的目录 |
|---|---|---|
| DSK | 桌面端 | `apps/desktop/` |
| WEB | Web 端与工作区服务 | `apps/web/`、`services/workspace/` |
| ADM | 管理端与认证页 | `apps/console/`，管理端的页面插件与认证渠道插件，微信确认小程序 |
| PKG | 插件与共享库 | `packages/`、`contracts/`，DSH 宿主插件，两边都能装的页面插件，渲染器 |
| DIST | 发行目录与 DSH 升级 | `distribution/`、`patches/`，版本矩阵（`versions.json`、`tools/check-versions.mjs`） |
| SBX | 沙箱 | `sandbox/`，托管实例的 CubeSandbox 底座 |
| DEP | 部署清单与两套装配 | `deploy/`（还没有建） |
| BIZ | 业务组件与工业场景 | 带业务的组件、工业参考应用、历史系统与设备一侧 |
| DOCS | 文档、文档站与开发者入口 | `docs/`、`website/`，以后的 `jx` 命令行与 MCP 服务 |
| QA | CI、门禁与工程检查 | `.github/workflows/`、`tests/`、`tools/check-shell-vars.mjs` |
| PM | 任务看板与协作 | `pm/`、`tools/pm.py` |

`DOCS`、`QA`、`PM`、`DEP` 四个代码与 Kun 的同名领域意思一样。新增领域代码要改 `tools/pm.py` 里的 `AREAS` 和这张表，不要自行加。

`stage` 记[路线](../docs/13-roadmap.md)第 2.1 节的里程碑：

| 值 | 里程碑 | 值 | 里程碑 |
|---|---|---|---|
| M0 | 迁移收口 | M5 | 应用互通与市场 |
| M1 | 能问能查 | M6 | 历史系统 |
| M2 | 能办事 | M7 | 协同与人审 |
| M3 | 一句话做应用 | M8 | 端与三级 |
| M4 | 给 Agent 加组件 | MX | 不挂里程碑 |

只有文档写明了对到哪个里程碑时才写 M0 至 M8，比如确认卡的最小一圈对应 M2、生成应用的最小一圈对应 M3、历史系统接入就是 M6；其余写 MX，比如提前做的管理端、CI 与工程检查。不要自行把工作线派到里程碑上。

`wave` 记路线第 2.2 节的工作线编号：

| 值 | 工作线 | 值 | 工作线 |
|---|---|---|---|
| 0 | 收拢 | 6 | 管理端 |
| 1 | 四件要写清楚的事 | 7 | DSH 对接与升级 |
| 2 | Kun 的网站 | 8 | 既有的三条线 |
| 3 | 模型服务的标准接口 | 9 | 界面包 |
| 4 | 权限统一 | 10 | 标准 |
| 5 | 两种形态、两个版本 | 11 | 工业 |

线 2、3、4 的活在 Kun；匠心这边接着它们的界面，记在线 6（管理端）或线 7（DSH 对接）上。任务看板、工程检查这类过程上的事记在线 10：[遵循的标准](../docs/12-standards.md)第 3.3 节把任务与看板列在「过程与测试」里。

`priority`：P0 是文档里写明先做、先补、排在第一的；P1 是已定、接着要做的；P2 是延期、要先出提议或排在后面的。最初那批任务的优先级是整理时照文档排的，不是裁定，要调就改 `priority` 字段。

## 5 日常怎么用

命令都在仓库根目录跑，只要 Python 3（3.9 以上）。装有 PyYAML 时用它读头部，没有也行。

| 想做什么 | 命令 |
|---|---|
| 看进度 | `python3 tools/pm.py build` 以后打开 `pm/index.html`；或 `python3 tools/pm.py stats` 打印进度表 |
| 找能开始的任务 | 看板「待办」列按可做先后排，绿色「可开始」在前；或 `python3 tools/pm.py list --status todo` |
| 认领并开始 | `python3 tools/pm.py set JX-ADM-003 --status doing --owner 你的名字 --by 你的名字 --note "开始"` |
| 记录进展 | `python3 tools/pm.py set JX-ADM-003 --by 你的名字 --note "一句话进展"` |
| 提交评审 / 完成 | `--status review` / `--status done`，并把「验收」里完成的项打勾 `[x]` |
| 卡住了 | `--status blocked --note "等什么"` |
| 新建任务 | `python3 tools/pm.py add --by 你的名字 --stage MX --area ADM --wave 6 --title "..." --priority P1 --estimate 2d --depends JX-ADM-001 --ref docs/03-product.md#4` |
| 校验 | `python3 tools/pm.py validate` |
| 本机生成看板与进度表 | `python3 tools/pm.py build`（写到 `pm/`，已被 `.gitignore` 忽略；`--out 目录` 写到别处） |

日志必须署名：`set`、`add` 带 `--by 你的名字`，或者设环境变量 `PM_ACTOR`；两样都没有时命令报错，`validate` 也不认署名为 someone 的日志行。编码代理署代理名（`claude`、`codex` 这类），见协作约定第 9 节。

改了任务文件，只提交任务文件，提交前跑一遍 `validate`；不要提交 `pm/index.html`、`pm/tasks.json`、`pm/STATUS.md`。

## 6 状态与规则

- `todo → doing → review → done`，任何时候可以进 `blocked`，解除以后回到原来的状态。开了 PR、等评审是 `review`，合入以后才是 `done`。
- `done` 的条件：验收条目全部打勾，相关的代码或文档已经合入，进度日志里有一条「完成」。
- 先建档再交付：任务以 `todo` 或 `doing` 建档、认领以后再提交实现，不要在建任务的那次提交里直接写 `done`。例外只有一种：补登已经合入的工作，日志里写明依据，比如随哪几个 PR 合入。
- 一个任务一个负责人；换人就改 `owner`，并写一条日志。
- 任务文件里不写设计。设计写在 `docs/` 或代码旁边的说明里，任务只放 `refs`。
- 拆得不对可以拆分或合并：新建任务，把旧任务标 `done` 并在日志里写「拆为 …」；作废的标 `done`，写「作废：原因」。
- 要人拍板的事不建任务。本仓库不放决策记录（见 `AGENTS.md`「规则」），所以没有 Kun 那样的决策任务：写进对应文档的「待定」一节或协作约定第 10 节的清单，等人裁定；卡住的任务标 `blocked`，日志里写清等的是哪一条。纯技术的选择交给整理者（协作约定第 3 节）。
- 拿不准状态的，标 `todo`，日志里写「状态待核」和拿不准的原因。
- 本仓库是公开的：任务里不写本机路径和用户名，不写裁定的编号，不写私有仓库或私有文档里的内容，不写还没修复的安全问题的细节。`validate` 会拦本机路径和像裁定编号的写法（`P` 加两到三位数字），其余靠评审。

## 7 提交信息与 PR

提交信息写清改了什么、为什么，末尾带任务编号，比如 `feat(console): 认证页加找回密码 [JX-ADM-003]`；一次提交做了几个任务就带几个编号。PR 描述里写上任务编号，列出验收的完成情况和没解决的问题。这样从任务追得到提交，从提交追得到任务。

交接点是 PR：在分支上做完、开 PR、把任务标 `review`；评审合入以后标 `done`，日志里写「已合入 PR #n」。

给编码代理派一个现成的任务，可以把下面这段原样交给它：

```text
读 AGENTS.md 与 pm/README.md。认领任务 <ID>：
python3 tools/pm.py set <ID> --status doing --owner <你的代理名> --by <你的代理名> --note "开始"
按任务 refs 指向的文档实现，验收条目逐条满足并在任务文件里打勾 [x]。
在分支上工作，每次提交信息末尾带 [<ID>]。
完成后：python3 tools/pm.py set <ID> --status review --by <你的代理名> --note "一句话总结"，
再 python3 tools/pm.py validate 并提交任务文件（生成物不进 git），然后开 PR，描述里列出验收完成情况与没解决的问题。
遇到要人拍板的问题：写进对应文档的「待定」或协作约定第 10 节，把本任务标 blocked，不要自行改设计。
```

## 8 和 Kun 的看板

两个仓库各有一份任务目录，`jiangxin` 放汇总看板（协作约定第 4 节）。汇总看板还没有建，登记为 `JX-PM-002`。

一样的：任务文件的格式与头部字段，五种状态，进度日志的写法与署名规则，`validate`、`build`、`list`、`stats`、`add`、`set` 六个命令和它们的参数，生成物不进 git。

不一样的：

| | Kun | 匠心 |
|---|---|---|
| 命令 | `python3 scripts/pm.py` | `python3 tools/pm.py` |
| 编号 | `S<阶段>-<领域>-<序号>` | `JX-<领域>-<序号>` |
| `stage` | S1 至 S4 四个阶段 | 里程碑 M0 至 M8，不挂里程碑写 MX |
| `wave` | S1 的四波，决策类为 0 | 路线第 2.2 节的工作线 0 至 11 |
| `area` | Kun 的领域 | 第 4 节的十一个领域 |
| `type` | 有 `decision`，领域 `DEC` 放待拍板的决策 | 没有决策类，要人拍板的事写进文档的「待定」 |
| `add` | `--wave` 缺省是 1 | `--wave` 必填，免得照 Kun 的命令抄过来时悄悄记到线 1 |
| `list` | 按状态、领域、负责人、阶段筛选 | 另加 `--wave` 按工作线筛选 |
| 额外的校验 | 禁用词 | 本机路径、像裁定编号的写法 |
| 看板在哪看 | 集群里的看板；CI 产物 `pm-board` | 本机生成；CI 只校验、确认能生成，不发布 |

跨仓库的引用：`depends` 只写本仓库的任务。要等 Kun 的某个任务，在「背景」里写 Kun 的任务编号，比如等 Kun 的 S1-RT-041 定下的契约；卡住时标 `blocked`。只影响 Kun 的事在 Kun 的仓库里登记（协作约定第 3 节）。

## 9 以后怎么发布看板

现在看板只在本机生成，没有发布；要不要发布、发到哪里，还没有定。以后要发布时，有两种接法：

- **随文档站发布。** 在 `docs-site` 工作流构建站点之后跑 `python3 tools/pm.py build --out website/doc_build/pm`，看板就随站点发到 `/pm/`。工作流的触发路径和发布脚本核对的那组路径都要加上 `pm/**` 与 `tools/pm.py`，站点导航加一个入口。看板页不依赖外部资源，放在哪个路径下都能打开。
- **作为 CI 产物。** 在 `pm` 工作流里加一步上传（`actions/upload-artifact`，按提交钉住），把 `build --out` 写出的目录传成产物，下载后离线打开，和 Kun 的 `pm-board` 一样。
