# 接手指南

> 状态：整理时的安排。这一页只指路：规矩写在各篇里，这里说从哪读起、一件活怎么接着做、几块关键设计各在哪。和各篇有出入时，以各篇为准。

给刚接手的人和编码代理看，用哪一种代理都一样：规则只有一套，入口是仓库根的 [AGENTS.md](https://github.com/CavaiLAB/jiangxin/blob/main/AGENTS.md)。

## 1 先读这几样

按顺序读，前四样读完再动手：

1. [README](https://github.com/CavaiLAB/jiangxin/blob/main/README.md)：平台是什么，匠心、Kun、DSH 各管什么，仓库里现在有什么。
2. [AGENTS.md](https://github.com/CavaiLAB/jiangxin/blob/main/AGENTS.md)：规则，和每个目录是什么、用什么检查。
3. [术语表](glossary.md)：名字各指什么。「组件」这个词有三个意思，见下面第 5.1 节。
4. [协作约定](14-governance.md)：第 2 节分支与合并，第 3 节方向怎么定，第 9 节一件活怎么走、怎么验收，第 11 节公开仓库里不放什么。
5. [快速上手](18-quickstart.md)：在本机把工作区跑起来，改一处看到变化。
6. [任务看板的说明](https://github.com/CavaiLAB/jiangxin/blob/main/pm/README.md)：任务文件长什么样，编号怎么取，提交信息怎么带编号。

要动企业级框架，去 Kun 的仓库，照那边的 [AGENTS.md](https://github.com/CavaiLAB/kun/blob/main/AGENTS.md) 办；Kun 的文档在[它自己的站点](https://kun.zcclaw.cn/)。DSH 是上游的运行时，版本钉死，不改它的源码。

## 2 一件活从头到尾

细则在[协作约定](14-governance.md)第 9 节，这里是顺序：

1. **找活。** 看 `pm/tasks/` 里状态是 `todo` 的任务；别人做到一半的，看状态是 `doing`、`review` 的任务和开着的 PR（草稿 PR 表示还没做完）。
2. **认领。** `python3 tools/pm.py set <编号> --status doing --owner <名字> --by <名字> --note "开始"`。看板上没有的活先登记成任务再做；要人拍板的事不建成任务，写进对应文档的待定里。
3. **开分支。** 从最新的 `main` 开，分支名带自己的前缀。
4. **照任务单做。** 范围、完成标准、不能碰的地方都在任务文件里。碰到要拍板的事停下来登记，不自己定；纯技术的选择也交给整理者。
5. **自查。** 仓库根 `pnpm run check`；改了文档在 `website/` 下 `pnpm build`；改了 shell 脚本跑 `node tools/check-shell-vars.mjs`。界面上的改动要自己在界面上走一遍，留截图。
6. **开 PR。** 任务置 `review`，「验收」里做完的项打勾。PR 描述里写清：做了什么，每条完成标准怎么验的、结果是什么，留下了什么没做，有哪些事要人定。不自己合并。
7. **独立验收。** 验收方自己检出、自己跑，结论是通过、通过留尾巴、退回三种。退回的意见在原分支上追加提交来改。
8. **合并。** 照协作约定第 2 节。合入以后任务置 `done`。

## 3 接别人做到一半的活

- 先读任务文件的进度日志和验收勾选，再读 PR 的描述与评论。前一个人报的结果只当线索：自己检出、自己把检查和测试跑一遍，再往下做。
- 在原来的分支上接着追加提交，不改写已经推送的历史。动手前把最新的 `main` 合回分支。
- 把任务文件的 `owner` 改成自己，进度日志记一笔从哪个提交接的手。
- 验收过的 PR，头又动了，合并以前把新的提交再验一遍。
- 工作树里有没提交的改动时，先看差异、跑相关的测试，再决定留还是丢；说不清来历的不要直接提交。

## 4 最容易踩的几条

- **已定和提议分开。** 文档里标「已定」的才是定了的。产品负责人没有裁定的事，不写成已定，也不照着去实现。
- **这是公开仓库。** 不放密钥、内部地址、没修复的安全问题的细节、私有仓库的内部实现；不写参考平台和对标项目的名字；不写裁定的编号。对代码、注释、测试数据、提交说明、截图一样适用。
- **任务编号会撞。** 几路并行时，没合并的分支上占的号互相看不到。建任务前先看开着的 PR（含草稿）里新增了哪些任务文件。
- **入口文件一批只由一路改。** 根目录的 `README.md`、`AGENTS.md`、`CONTRIBUTING.md`，别的路要改其中的句子，交给那一路。
- **鉴权、隔离、凭据、出网。** 这类改动除了平常的验收，合入前另做一次只读的安全复核（现在的做法）。生成配置的工具要亲手喂带注入的输入试一遍。
- **界面验收别只看组件自己。** 在真的弹窗、抽屉、深色、窄屏里各看一遍；跑无障碍扫描时把旁边的控件一起扫。
- **示意图里不出现真实的企业、人名与数据。**

## 5 关键设计各在哪

### 5.1 组件

「组件」在文档里有三个意思，先分清说的是哪一个：

| 说的是 | 是什么 | 读哪里 |
|---|---|---|
| 界面组件 | 按钮、选择器、表格这些控件 | 本节下面 |
| 插件的组成部分 | 技能、连接器、页面、工具这些，一个插件由它们组成 | [一切皆插件](05-plugin-model.md)第 2 节，本页第 5.2 节 |
| Kun 的组件 | 企业级框架里后端的功能单元 | [在平台上做开发](11-development.md)第 5 节，Kun 的文档 |

界面组件：

- **用哪一套（已定）。** DSH 自带的控件优先；DSH 没有的补在 `@jx/ui-kit`，用 shadcn 这一套加 Tailwind。管理端、认证页与 DSH 插件共用同一套。见[设计规范](16-design.md)第 4 节，用色与间距这些基础层在第 3 节。
- **怎么加、怎么写、怎么查。** [界面包的说明](https://github.com/CavaiLAB/jiangxin/blob/main/packages/ui-kit/README.md)里的「加一个组件怎么做」「写组件的规矩」「放进 DSH 弹窗的两条规矩」「检查」，文末「还没做的」是待补的清单。
- **交付与验收。** 照[协作约定](14-governance.md)第 9 节：先有任务单，做完开 PR，验收方独立验。组件的完成标准至少包括键盘操作、读屏、深浅两套、禁用与出错两态、放进弹窗和抽屉以后的表现。

### 5.2 插件

- **模型。** [一切皆插件](05-plugin-model.md)：组成部分、表面、目录与安装。平台上的应用都是插件，经市场接入。
- **两种写法。**
  - DSH 的插件（带界面的 Cordis 包）：[在平台上做开发](11-development.md)第 3、4 节，从[快速上手](18-quickstart.md)和[示例插件](https://github.com/CavaiLAB/jiangxin/blob/main/examples/hello-plugin/README.md)起步，构建用 `@jx/plugin-build`，脚本见[插件开发脚本](https://github.com/CavaiLAB/jiangxin/blob/main/tools/plugin-dev/README.md)。
  - 通行布局的插件（技能加连接器）：[插件标准](20-plugin-standard.md)第 3 至 5 节，例子在 [`examples/plugins/`](https://github.com/CavaiLAB/jiangxin/blob/main/examples/plugins/README.md)，装进本机的 DSH 用[插件导入器](https://github.com/CavaiLAB/jiangxin/blob/main/tools/plugin-import/README.md)。
- **放在哪、进不进发行目录。** [包与应用的去向](15-packages.md)，[`plugins/` 的说明](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/README.md)，[发行目录的说明](https://github.com/CavaiLAB/jiangxin/blob/main/distribution/README.md)。
- **交付前。** [插件标准](20-plugin-standard.md)第 9 节的清单，加仓库根的 `pnpm run check`。

### 5.3 连接器

- **规范。** [插件标准](20-plugin-standard.md)第 6 节：连接器怎么声明、怎么登录、带界面的连接器；第 7 节是安全要求。
- **登录与令牌（已定）。** 平台代走授权、代持令牌，成员的令牌不进工作区实例。定在 Kun 的 ADR-025「连接器代持授权」，在 Kun 的仓库里；插件标准第 6 节照抄了相关的原句。
- **本机怎么验。** [假授权服务器](https://github.com/CavaiLAB/jiangxin/blob/main/tools/mock-oauth/README.md)、[假连接器](https://github.com/CavaiLAB/jiangxin/blob/main/tools/mock-connector/README.md)、[本机联调环境](https://github.com/CavaiLAB/jiangxin/blob/main/tools/dev-env/README.md)（一条命令起真的 Kun）。
- **做到哪、接着做什么。** [插件标准](20-plugin-standard.md)第 10 节按顺序列了七步，每步写了在哪个仓库、哪个任务、现在什么状态。接手连接器这条线，从那张表的第一行没做完的开始。
- 这条线全是凭据与出网，第 4 节说的安全复核每个 PR 都要做。

### 5.4 客户端界面

- **设计稿。** [客户端界面设计](22-client-design.md)：侧栏、对话区、右侧区域、搜索、成果、日程、插件、设置、登录窗口，每块带示意图，写明哪些已定、哪些是提议、哪些没核对过做不做得到；对应的静态 HTML 样张在 [`design/`](https://github.com/CavaiLAB/jiangxin/blob/main/design/README.md)。
- **规范。** [设计规范](16-design.md)。设计稿和规范最后一起定稿（已定），在那以前各页面照现有的做法做。
- **代码。** 桌面端的壳在 [`apps/desktop/`](https://github.com/CavaiLAB/jiangxin/blob/main/apps/desktop/README.md)，Web 端在 [`apps/web/`](https://github.com/CavaiLAB/jiangxin/blob/main/apps/web/README.md)；界面上的东西大多是 DSH 的插件，放进 DSH 留出的位置里，见 [DSH 与企业级平台的对接](09-dsh-integration.md)。
- **状态。** 登录窗口这一块在做；其余的外壳还没有开工，开工次序是提议，见设计稿那一页。

### 5.5 其余常用的

| 要找 | 读 |
|---|---|
| 请求怎么走、权限与模型服务、部署 | [总体架构](04-architecture.md) |
| 会话内与跨会话的记忆 | [记忆](19-memory.md) |
| DSH 出了新版怎么升 | [DSH 更新之后做什么](10-dsh-upgrade.md) |
| 各处钉的版本 | [版本矩阵](17-versions.md) |
| 里程碑与工作线 | [路线](13-roadmap.md) |

## 6 现在有哪些活在途

不在这一页维护，免得过时。看三处：

- 任务看板里状态是 `doing`、`review` 的任务（任务文件的进度日志写了做到哪）。
- 两个仓库开着的 PR，草稿也算：[匠心](https://github.com/CavaiLAB/jiangxin/pulls)、[Kun](https://github.com/CavaiLAB/kun/pulls)。
- 连接器这条线的顺序，在[插件标准](20-plugin-standard.md)第 10 节。

## 7 这一页怎么改

规矩变了，改它所在的那一篇；这一页只在入口、顺序、指向变了的时候改。新增一块关键设计，在第 5 节加一小节，写清规范、代码、怎么验、做到哪四样各在哪里。
