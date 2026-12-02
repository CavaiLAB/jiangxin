# DSH 更新之后做什么

> 状态：2026-11-26 新写，2026-11-27 跟上产品负责人对待定事项的答复，2026-12-01 又跟上他的一次答复。产品负责人要文档写清楚四件事（已定），本文答其中一件：DSH 更新之后要做哪些工作。
>
> 本文是总的清单和顺序。具体的命令写在代码旁边的说明里，本文只链过去，不抄一遍。
>
> 两种标注：**已有**是仓库里现在就有的做法、脚本和检查，对着文件核对过；**提议**没有裁定。引到已经裁定的事时写「已定」，定了先放着的写「延期」。更新策略里，这几条已定（2026-11-27）：只跟 rc 线，每条线升一次，最多落后一条线，先小范围再全部，升级只往前走、回退靠备份，安全修复走加急；托管实例以加固过的配置为基线，每次升级 DSH 重新验证。更新策略其余的做法，即什么时候算到点、怎么送到用的人手里、加急怎么做、升级记录放在哪，仍是提议。
>
> 到现在为止还没有真的升过一次：DSH 从 2026-11-20 放进仓库起，钉的就是 `0.2.2-rc.5`。2026-12-02 在这一版上把第 6 节的检查照着走了一遍：能脚本化的对照有了入库的基线，要跟着版本改的地方有了核对脚本，走不通、写错和漏掉的地方改在了本篇和代码旁边的说明里。第一次真升的时候，还要边做边改这一篇。

## 1 一页清单

DSH 出了新版本，不用马上做什么。版本是钉死的，上游发版不会自己进到产品里。要做的是定期看一眼上游；到了该升的时候，按下面的顺序做一次。

| 步 | 做什么 | 在哪一节 |
|---|---|---|
| 1 | 判断这次升不升、升到哪一版 | 第 3 节 |
| 2 | 读新版本的升级指南，对着接触面清单看碰到了哪几项 | 第 4 节 |
| 3 | 在旧版本上把带基线的几项检查对一遍，确认基线就是升级前的样子；要演练的话，留一份用过的状态目录 | 第 6 节 |
| 4 | 改版本，照核对脚本的清单改齐跟着版本走的地方，重新打包插件包 | 第 5 节 |
| 5 | 过检查，和基线对比，按结果改配置补丁和品牌包 | 第 6 节 |
| 6 | 桌面端重新打包；托管实例换版本 | 第 7 节 |
| 7 | 改文档里的版本号，更新基线，留一份升级记录 | 第 10 节 |
| 出了问题 | 把这次升级整个撤掉；状态从升级前的备份恢复 | 第 8 节 |

## 2 先知道的几件事

这一节说的都是已有的事实。

- **版本钉死在一处。** `distribution/package.json` 里写 DSH 的精确版本，不写范围。Web 端和桌面端共用这一个发行目录，改这一处，两端一起换。
- **不改 DSH 的源码。** 我们的东西只有自己写的插件包，和叠在 DSH 配置上的补丁。所以升级不用合并源码，要做的是让这两样跟上新版本。
- **上游的节奏。** DSH 现在发的全是预发布版，2026-08-17 到 2026-11-18 发了 41 个，近 400 个包统一版本号一起发，见[核对过的 DSH 事实](https://github.com/CavaiLAB/jiangxin/blob/main/distribution/docs/dsh-facts.md)第 9 节。上游在源码根目录的 `AGENTS.md` 里写明：公开的接口还没有稳定，改了由使用方自己跟；对外看得见的破坏性变更，逐条写进升级指南。
- **有三种失效不报错。** 升级要过的检查，多半是为它们设的：
  1. 插件包声明的 DSH 版本对不上时，DSH 不报错，只把这个插件停用，照常启动。品牌包被停用，产品就带着 DSH 自己的品牌起来。
  2. 配置补丁按行的 id 命中。上游改了行的 id 或者默认值，补丁落空，也不报错。
  3. 品牌包有几处靠 DSH 的内部结构换掉界面上的字样和图形。上游改了结构，它们悄悄失效，DSH 的字样重新露出来。
- **贴着 DSH 的地方记在一处。** 我们的代码直接碰到的 DSH 接口、配置行、环境变量和文件，列在[接触面清单](https://github.com/CavaiLAB/jiangxin/blob/main/distribution/docs/touchpoints.md)里。升级就是照这份清单逐项重验。

## 3 什么时候升

现有的说明里只有一句：一次只升到一条小版本线的最后一个 rc（已有）。下面前三条已定，其余是提议。

1. **只跟 rc，不跟 alpha**（已定）。 npm 上 `latest` 标签指的就是 rc 这条线。写这一篇时（2026-11-26）它指的是 `0.2.2-rc.5`，和钉的版本一样，没有落后；`alpha` 标签指的是下一条线的 alpha。2026-12-02 再看：`latest`、`next` 还是 `0.2.2-rc.5`，`alpha` 是 `0.2.3-alpha.3`，下一条线还没有 rc，没有要升的。
2. **一条线升一次**（已定）。什么时候算到点是提议：上游下一条线出了第一个 rc，或者这条线超过 7 天没有新的 rc，就升到这条线的最后一个 rc。线的中途不追每一个 rc。
3. **最多落后一条线**（已定）。隔得越久，一次要读的升级指南条目越多，要改的地方越多。
4. **产品发版不等 DSH。** 产品的版本号是日历版本号（已定）。DSH 的版本不进产品的版本号，只在关于里显示「基于 DSH 某版构建」。一次产品发版可以不动 DSH。
5. **升级单独做成一个改动。** 不和功能混在一起，出了问题好退。
6. **每周看一眼上游。** 看有没有新版本，新的升级指南条目里哪些碰到了接触面清单。看版本的命令在[发行目录的说明](https://github.com/CavaiLAB/jiangxin/blob/main/distribution/README.md)「升级 DSH」开头。现在没有人定期做这件事，也没有定时跑的脚本。

例外是加急：安全修复走加急（已定），见第 9 节。

## 4 升之前读什么

1. **新版本的升级指南**（已有的做法）。在 DSH 源码的 `docs/upgrade-guide/v<版本>/<条目>/` 下，每个条目一份 `guide.md`，分「Change」和「Migration」两节；同目录的 `guide.zh.md` 是中文，总表是同一层的 `README.md`。它也随 npm 包发，装好以后在 `node_modules/@deepseek-ai/dsh/docs/upgrade-guide/` 下。目录名里的版本是**升级前**的那一版：上游在总表里写明，`v<T>` 一节列的是从 T 升到它的下一版要改的，T 不是目标版本。所以从现在钉的版本升到目标版本，要读的是 `v<现在钉的版本>` 起、到目标版本的前一版为止的各节；没有破坏性变更的版本没有这一节。现在钉的版本那一节只在更新的包里才有：钉的 `0.2.2-rc.5` 的包里最新的一节是 `v0.2.2-rc.4`，写的是从 rc.4 升到 rc.5 要改的。
2. **接触面清单**（已有）。拿升级指南的条目逐条对[接触面清单](https://github.com/CavaiLAB/jiangxin/blob/main/distribution/docs/touchpoints.md)，看碰到了哪几项。桌面壳特别看这几类：Web 模式的启动参数、就绪行、认证、profile 与补丁的叠加、状态目录。
3. **新版本的源码**（已有的做法）。按标签检出到仓库根下的 `upstream/dsh-ref`，这个目录不入库；浅克隆一个标签约 250 MB，命令在发行目录的说明「升级 DSH」第 2 步。接触面清单里标「摸出来的」「内部」的那几项，文档里没有，只能对着源码看；源码补丁的检查也要它。
4. **说明里讲升级的小节**（已有）：[品牌包的说明](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/brand-theme/README.md)的「升级 DSH 时」和「换不掉或靠取巧的位置」；[插件构建工具的说明](https://github.com/CavaiLAB/jiangxin/blob/main/packages/plugin-build/README.md)的「升级 DSH 时核对」。
5. **上一次的升级记录**（提议，现在还没有）。

## 5 要改哪几处

下表逐行对着仓库核对过。怎么改、跑什么命令，在右边一栏指的说明里。

跟着版本走的地方有一份清单和一个核对脚本（已有，`distribution/scripts/check-dsh-version.mjs`）：加 `--list` 列出每一处在哪、为什么要跟着改；不带参数逐处核对，和 `distribution/package.json` 钉的版本对不上就失败。发行目录装了依赖时，它还拿装好的 DSH 核几样内容：品牌包的首页夹具、许可全文、照抄的 `personaPrefix`、插件构建工具的共享模块表，以及 `@deepseek-ai/cordis`、`@deepseek-ai/schemastery` 的版本。CI 的 `distribution` 工作流跑它，触发路径照它读的范围定，改了别处写着的版本也在那个 PR 上核。它和版本矩阵的核对（`pnpm run versions:check`，见[版本矩阵](17-versions.md)第 3 节）各管一处：版本矩阵只管 `versions.json` 里登记的来源和跟着写的几处，CI 里也跑；这个脚本管下表的全部地方和装好的 DSH 的内容，两边都登记的锁文件、catalog、`engines.dsh` 两边都查。

| 改哪里 | 改什么 | 说明在哪 |
|---|---|---|
| `distribution/package.json`、`distribution/package-lock.json` | DSH 的精确版本；刷新锁文件 | [发行目录的说明](https://github.com/CavaiLAB/jiangxin/blob/main/distribution/README.md)「升级 DSH」第 3 步 |
| `pnpm-workspace.yaml`、`plugins/brand-theme/package.json`、`plugins/enterprise-workbench/package.json`、`packages/ui-kit/package.json`、`packages/platform/package.json` | 根 catalog 里的 DSH 依赖、`engines.dsh` 与对等依赖都写新的精确版本；在仓库根重跑 `pnpm install` 刷新 `pnpm-lock.yaml`。catalog 里的 `@deepseek-ai/cordis`、`@deepseek-ai/schemastery` 和两个插件包对 cordis 的对等依赖，跟着新版 DSH 自己声明的范围改 | 同上；[packages 的说明](https://github.com/CavaiLAB/jiangxin/blob/main/packages/README.md)、[plugins 的说明](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/README.md) |
| `versions.json`、`docs/17-versions.md` | 版本矩阵里 DSH 那一项的值，和那一篇里的两张表。`pnpm run versions:check` 核对它们和上面两行的各处一致，漏改的会报出来 | [版本矩阵](17-versions.md)第 4 节 |
| `packages/plugin-build/src/build-plugin.mjs` | 开头的共享模块表 `DSH_PLATFORM_MODULES`，和产物的外壳格式，对着新版本的源码核对 | [插件构建工具的说明](https://github.com/CavaiLAB/jiangxin/blob/main/packages/plugin-build/README.md) |
| `packages/platform/src/standalone/` | 独立宿主引入的 `@deepseek-ai/dsh-client-ui-theme/src/styles/*.css` 与 `dsh-primitives.ts` 重导出的 `./src/*` 子路径，对着新版本核对并跑 `pnpm --filter @jx/platform check` 与 `pnpm --filter @jx/console e2e:channels` | [平台 SDK 说明](https://github.com/CavaiLAB/jiangxin/blob/main/packages/platform/README.md)；[接触面清单](https://github.com/CavaiLAB/jiangxin/blob/main/distribution/docs/touchpoints.md) |
| `plugins/brand-theme/` 的源码 | 补丁里照抄的那句 `personaPrefix`；文案覆盖表的键；三处靠内部结构的样式和脚本；读语言设置用的两个名字。另有三处跟着版本走：`src/brand.ts` 里的 `pinnedVersion`，`NOTICE.md` 里的版本，单测里那份首页 HTML 的夹具（要和新版发布的 `index.html` 逐字相同） | [品牌包的说明](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/brand-theme/README.md)「升级 DSH 时」，跟着版本走的三处也写在那里 |
| `apps/console/auth/NOTICE.md` | 认证页的第三方声明里写着用到的 DSH 包的版本 | 核对脚本的清单 |
| `distribution/vendor/`，`distribution/patches/` 里 `70-`、`80-` 开头的两个补丁 | 不手改。插件包改完以后，跑打包脚本 `distribution/scripts/vendor-packages.sh` 重新生成 | [发行目录的说明](https://github.com/CavaiLAB/jiangxin/blob/main/distribution/README.md)「插件包怎么装进来」 |
| `distribution/patches/90-presets.yml` | 不手改。它把 DSH 自带的会话预设整行抄过来、改了压缩的参数，换版本要从新版本的预设重新生成（`distribution/scripts/gen-presets-patch.mjs`），看清上游的预设变了什么：新的工具、改了的配置、多出的预设。上游给压缩那一项写了自己的配置时，脚本会停下，先对一遍再定怎么合 | [发行目录的说明](https://github.com/CavaiLAB/jiangxin/blob/main/distribution/README.md)「会话预设里的压缩参数」「升级 DSH」第 6 步 |
| `distribution/patches/` 里其余的补丁 | 按合成配置的对比结果改：上游改了行的 id，改了默认值，或者给整行替换的那几行加了键 | 同上，「每个补丁」「基线」「升级 DSH」第 6 步 |
| `tests/egress/build-images.sh`、`tests/egress/run.sh`、`apps/web/proxy-test/run.sh` | 外联检查用的镜像，标签里写着 DSH 的版本，三个脚本里都有；`tests/egress/docker/dsh.Dockerfile` 的注释里也写着版本。改完重建镜像。浏览器脚本里有一步点的是这一版插件页上的一个插件，换版本时可能要改 | [外联检查的说明](https://github.com/CavaiLAB/jiangxin/blob/main/tests/egress/README.md)「怎么跑」，标签要跟着改也写在那里 |
| `apps/desktop/tests/isolation.test.js` | 有一条单测写死了钉的版本号，要跟着改，不然单测不过 | [桌面壳的说明](https://github.com/CavaiLAB/jiangxin/blob/main/apps/desktop/README.md)「接触面」 |
| `apps/desktop/tests/steps/` 下的界面操作脚本 | 按界面上的文字找元素的几行，上游改了文字要跟着改。品牌回归会先在浏览器里确认这几个元素还在 | [桌面壳的说明](https://github.com/CavaiLAB/jiangxin/blob/main/apps/desktop/README.md)「接触面」 |
| `apps/desktop/src/overlay.js` | 注释里记着 `workspace-controller` 这一行在钉的版本里没有别的默认配置：壳的补丁整行替换这一行。先看合成配置的基线里上游的这一行还是没有配置，再改注释里的版本号 | 核对脚本的清单 |
| `apps/web/managed/` | 托管工作区的过渡实现：读 `@deepseek-ai/dsh-web-app` 自带的预设补丁（压缩的参数和发行目录一样，取自 `distribution/scripts/preset-rows.mjs`），按源码路径引用 `@deepseek-ai/dsh-llm-pi-ai` 的 `src/config.ts`，`host.yml` 按行 id 关掉几行。换版本要重建镜像、跑冒烟。其中的模型适配器 `adapter.mjs` 桌面端的平台模式也用，`apps/desktop/` 下 `npm run smoke:platform` 查 | [发行目录的说明](https://github.com/CavaiLAB/jiangxin/blob/main/distribution/README.md)「升级 DSH」第 11 步 |
| `distribution/tests/settings-lock.mjs` | 脚本里临时建的测试用组合包，声明的 DSH 版本范围到 `0.3.0` 之前为止。升到 `0.3` 这条线或者更新的线时要改 | [发行目录的说明](https://github.com/CavaiLAB/jiangxin/blob/main/distribution/README.md)「升级 DSH」第 7 步 |
| `patches/` 下的源码补丁 | 每个补丁先看撤销条件是不是已经满足，满足就删；再对着新版本的源码检查，打不上的重写。打得上的，把文件头和 `patches/README.md` 里写的版本、标签改成新的。现在只有两个样例，没有用于任何构建 | [patches 的说明](https://github.com/CavaiLAB/jiangxin/blob/main/patches/README.md)「怎么检查」 |

改完的东西一起提交：版本、各处的锁文件、tarball、生成的补丁、手改的补丁、更新过的基线。

另有一处不影响产品：`apps/desktop/scripts/upstream-churn.mjs` 里有一张版本表，用来统计上游在我们关心的文件上改得多不多。要接着统计，就把新版本加进去。

## 6 过哪些检查

带基线的几项（第 5 到第 9 项），改版本之前先在旧版本上对一遍：都一致，基线才是升级前的样子。升级以后再对，差异就是这次升级带来的；逐条归到上游改的、要我们跟着改的、可疑的三类，都有了着落再更新基线。基线放在哪、怎么重新生成、怎么比，见[发行目录的说明](https://github.com/CavaiLAB/jiangxin/blob/main/distribution/README.md)「基线」。

按下面的顺序过。这些检查都能在本机跑；CI 里现在接上的有：第 1 项，改到前端工作区的 PR 上 `frontend` 工作流会跑；第 2 项不在 CI 里重新打包，但入库的 tarball 和生成的补丁跟源码对不对得上，`vendor` 工作流会核；第 3、5、6 项，改到发行目录或别处写着 DSH 版本的文件的 PR 上 `distribution` 工作流会跑，它也先过一次第 4 项；第 7 项，改到发行目录的启动器、补丁、依赖或外联检查本身的 PR 上 `egress` 工作流会跑；第 10 项的镜像构建和冒烟，改到 Web 端、工作区服务或发行目录的 PR 上 `workspace` 工作流会跑，冒烟经启动器也跑到第 4 项；第 11 项里的单测，`desktop` 工作流会跑；第 13 项，变量写法的检查（`checks` 工作流）和构建文档站（`docs-site` 工作流）在每个 PR 上跑；第 3 项里版本矩阵登记的那几处，`contracts` 工作流的版本矩阵核对也查，见第 5 节。其余的要接进 CI（已定），还没有做。「多久」是 2026-12-02 在钉的版本上实测的，不含第一次装依赖、下载镜像和浏览器的时间。

| 顺序 | 检查 | 查什么 | 说明在哪 | 现状 |
|---|---|---|---|---|
| 1 | 各插件包自己的检查 | 类型检查、单测、构建。DSH 改了接口，类型检查能抓到一部分 | [packages 的说明](https://github.com/CavaiLAB/jiangxin/blob/main/packages/README.md) | 已有，约 40 秒 |
| 2 | 重新打包插件包 | 打包脚本先把上面的检查再跑一遍，然后生成 tarball 和两个补丁 | [发行目录的说明](https://github.com/CavaiLAB/jiangxin/blob/main/distribution/README.md)「插件包怎么装进来」 | 已有，约 20 秒。源码不变时重跑，tarball 里的每个文件和生成的补丁都不变；压缩的字节随 Node 用的 zlib 可能不同。入库的产物和源码对不对得上，CI 的 `vendor` 工作流核 |
| 3 | 跟着版本走的地方 | 第 5 节那些地方写的版本都和钉的一致；装好的 DSH 和品牌包夹具、许可全文、照抄的 `personaPrefix`、共享模块表对得上 | 同上，「升级 DSH」第 4 步 | 已有，不到 1 秒。版本矩阵登记的几处，`pnpm run versions:check` 也查，它是 `pnpm run check` 的第一步。CI 的 `distribution` 工作流跑 |
| 4 | 启动前检查 | 装的 DSH 正好是钉的版本；插件包装着，声明的版本认这个 DSH；合成配置时没有插件被停用；我们插入的行都在 | 同上，「启动前检查」 | 已有，不到 1 秒。启动器每次启动、桌面壳打包之前也自动跑；CI 里托管实例镜像的冒烟经启动器跑到它。它不查补丁落空 |
| 5 | 合成配置与会话预设 | 补丁碰到的那些行：行还在不在，默认值变没变，整行替换的那几行上游有没有多出键。整行抄来的会话预设（补丁 90）和新版本自带的预设重新生成的一样；上下文 32000 的模型上，中文会话还是在 75% 上下开始压缩、压完明显下降 | 同上，「基线」「会话预设里的压缩参数」「升级 DSH」第 6 步 | 已有。合成配置由脚本对比入库的基线，不到 1 秒，补丁落空只有这一项查得出来；预设补丁的核对不到 1 秒；压缩的行为检查用假模型起一个实例，约 10 秒。三样 CI 的 `distribution` 工作流都跑 |
| 6 | 设置锁定验证 | 该锁住的设置，界面上仍然改不动，结果和升级前一样 | 同上，「配置补丁」「基线」 | 已有，脚本对比基线，约 20 秒。CI 的 `distribution` 工作流跑 |
| 7 | 外联检查 | 实例往外连的地方和升级前一样：模型请求只发往指定的地址，没有多出别的外部地址 | [外联检查的说明](https://github.com/CavaiLAB/jiangxin/blob/main/tests/egress/README.md)；发行目录的说明「基线」 | 已有，要 Docker。脚本对比基线，两遍约 2～3 分钟。CI 的 `egress` 工作流跑 |
| 8 | 反向代理的验证 | 用令牌换 cookie、cookie 的属性、WebSocket，以及没带凭据、主机名不对时的应答 | [apps/web 的说明](https://github.com/CavaiLAB/jiangxin/blob/main/apps/web/README.md)第 3 节；发行目录的说明「基线」 | 已有，要 Docker。脚本对比基线，约 10 秒 |
| 9 | 接触面逐项核对，品牌回归 | 照接触面清单逐项看。品牌回归：文案审计里没盖掉的、带上游字样的句子应当是 0；启动加载页、对话进行中的样子、打开会话以后标签页上的标题；独立宿主跑 `pnpm --filter @jx/console e2e:channels` | [接触面清单](https://github.com/CavaiLAB/jiangxin/blob/main/distribution/docs/touchpoints.md)第 4 节；[品牌包的说明](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/brand-theme/README.md)「检查」「升级 DSH 时」；发行目录的说明「基线」 | 已有。品牌回归由脚本起实例、用无头浏览器走一遍并对比基线，约 30 秒；截图、深色和英文界面要人看。`e2e:channels` 约 10 秒 |
| 10 | 托管工作区的过渡实现 | 镜像构建得出来；镜像里的冒烟：实例启动、建会话、开放模型变了能跟上、设置读写得了且重启后还在、不提供 MCP 服务器的管理、权限的默认值改不了、照抄的权限那一行和 DSH 自带的一样、只能使用平台开放的模型、会话预设的压缩参数（生成的 `presets.yml` 和运行中实例实际登记的） | 同上，「升级 DSH」第 11 步 | 已有，要 Docker。有缓存时构建约 10 秒，冒烟约 10 秒（实例起三次） |
| 11 | 桌面壳 | 重新同步随包的发行目录；单测；不开窗口的冒烟，查启动参数、就绪行、换 cookie、不带凭据得 401；平台模式的冒烟（`npm run smoke:platform`），查平台模型适配器加载得了、模型目录和对话走得通、只能使用平台开放的模型；自检，含在窗口里发一条消息的那一条 | [桌面壳的说明](https://github.com/CavaiLAB/jiangxin/blob/main/apps/desktop/README.md)「验证」「接触面」 | 已有，冒烟和自检要 macOS。单测约 2 秒，CI 的 `desktop` 工作流跑；冒烟约 15 秒（默认占 3182 端口）；平台模式的冒烟要先装好 Electron；自检要起 Electron 的窗口进程，窗口不显示 |
| 12 | 源码补丁 | 补丁还能不能干净地打到新版本的源码上 | [patches 的说明](https://github.com/CavaiLAB/jiangxin/blob/main/patches/README.md) | 已有，现在只有样例。检出源码约 15 秒，检查不到 1 秒 |
| 13 | shell 脚本与文档站 | 改了 shell 脚本，跑变量写法的检查；改了 `docs/` 或根目录的说明，构建一次文档站 | [AGENTS.md](https://github.com/CavaiLAB/jiangxin/blob/main/AGENTS.md) | 已有。两样 CI 都跑：变量写法的检查在 `checks` 工作流，文档站在 `docs-site` 工作流 |

第 5 项查出补丁落空，就改补丁，再从第 4 项重来。

托管实例以加固过的配置为基线，每次升级 DSH 都要重新验证一遍（已定）。跑在 CubeSandbox 里的托管实例还没有实现，这项验证随它一起做。

现在没有的检查，提议补上：

| 缺什么 | 为什么要 |
|---|---|
| 带旧状态的升级演练 | 现有的检查没有一项是拿上一版用过的状态来启动新版本的。要拿一份用过的状态目录，里面有会话、改过设置，用新版本启动，看会话能不能开、设置在不在 |
| 回退演练 | 新版本写过以后，用旧版本再打开，看哪些读不了。回退时能不能不恢复备份，靠它来确认 |
| 检查接进 CI | 本节开头说的那些已接进 CI。第 8、9、12 项，第 11 项里的冒烟与自检，还靠人记得跑；要接进 CI 已定，还没有做 |
| 工作区服务与实例的对接点、管理端的外壳 | 管理端已有独立的浏览器外壳。DSH 页签适配和工作区服务接入时应补充接触面检查 |

## 7 送到用的人手里

### 7.1 桌面端

已有的：

- DSH 随安装包带。壳有意不做自动更新。所以桌面端升级 DSH，就是重新打包，出一个新的安装包，由用的人自己装。
- 打包时先从发行目录同步、重装随包的那一份，再跑启动前检查，查不过不打。
- 现在只出 macOS、Apple 芯片的应用包，不签名，不公证，没有发布过。正式的应用标识、签名、公证、状态目录放在哪，延期：等桌面端正式发布，签名和公证要先有证书。

见[桌面壳的说明](https://github.com/CavaiLAB/jiangxin/blob/main/apps/desktop/README.md)的「打包」「状态目录与隔离」。

提议分两步补：

1. 先做检查更新。壳向平台问四样：最新版本、最低可用版本、下载地址、校验值。有新版本就提示，由用的人自己下载安装；低于最低可用版本时只显示升级页，给安全修复用。这一步依赖桌面怎么连平台；那一件从延期提前，先出设计提议（已定），见 [DSH 与企业级平台的对接](09-dsh-integration.md)。
2. 有了签名证书以后，再做自动下载、校验、安装。

版本怎么比：日历版本号不能按语义化版本的规则比，壳里已经有一个按日历版本号的规则比较的函数（已有）。

单机版只有 Web 管理端加桌面工作区（已定），Agent 工作区照桌面端的办法送（提议）。

### 7.2 托管实例

托管实例只在企业版，跑在 CubeSandbox 里（已定），这一套还没有实现。仓库里现在有一版过渡的实现：工作区服务加普通容器，实例按名单预先分配，镜像在 `apps/web/managed/`，不是定案。先小范围再全部已定，其余是提议：

- 一个镜像对应一个产品版本，从发行目录装出来。
- 只在实例启动的时候换版本。空闲 30 分钟暂停（已定）；升级以后，暂停着的实例怎么换到新版本，延期，随 CubeSandbox 上的托管实例一起定（整理时的做法）。
- 一直不空闲的实例：界面上提示有新版本；过了期限，等到没有会话在跑、没有等着人确认的操作时再重启。
- 先小范围，再全部（已定）：自己人，一小部分人，全部。每一步看三样：实例启动的成功率，会话打开失败的次数，错误日志。
- 第一次用新版本打开某个人的状态之前，先备份他的状态目录。
- 新旧两个版本的实例会并存一段时间，工作区服务要同时认两个版本。
- 现行版本、先用新版本的名单、最低版本，这几个值在管理端里管。

### 7.3 现在的 Web 端

现在的 Web 端是在本机起的一个实例（已有）。升级以后重装发行目录的依赖，重新启动，就是新版本。见 [apps/web 的说明](https://github.com/CavaiLAB/jiangxin/blob/main/apps/web/README.md)。

## 8 出了问题怎么退

### 8.1 代码

- 照第 3 节，升级是单独的一个改动；退就是把它整个撤掉：版本、各处的锁文件、各插件包声明的版本、tarball、生成的补丁一起回到上一版，重装依赖，再过一遍启动前检查。
- 不要只把 `distribution/package.json` 里的版本号改回去。插件包钉的是精确版本，只改一边，启动前检查过不了（已有）。
- 来不及退，或者不想整个退：用配置补丁把出问题的功能先关掉。补丁是现成的手段，改完重启实例就生效（提议）。
- 桌面端没有更新的通道。已经装出去的安装包，只能靠再出一个装着旧版 DSH 的包来换。

### 8.2 状态

上游的说法，出自 DSH 源码里的文档，对着钉的这一版核对过：

| 上游怎么说 | 出处（相对 DSH 源码的根目录） |
|---|---|
| 已经发布过的会话数据，新版本要读得了；alpha、rc 的发布也算发布 | `docs/session-format-status.md` |
| 不保证能降级 | `AGENTS.md` |
| 要回到旧版本，写新格式之前先留一份一致的备份：旧版本可能在第一次写入以后就不认新的格式标记 | `docs/subsystems/storage.md` |

所以，下面第 1 条已定，其余四条是提议：

1. 升级只往前走。回退等于旧版本加升级前的备份（已定）。
2. 用新版本打开一份状态之前，先备份。要备份的至少是 DSH 的状态目录和共享的智能体目录，即 `DSH_HOME` 与 `DSH_AGENTS_HOME` 指的两处。范围还没有逐项认过。
3. 已经被新版本打开过的状态，回退时默认从备份恢复，会丢掉升级以后的内容。只有那次升级的回退演练证明旧版本能直接读，才可以不恢复。
4. 每份状态记一个「上次是哪个版本的 DSH 打开的」，记在状态目录外面。发现要用更旧的版本打开时，不直接启动，走恢复。
5. 升级以后，用的人自己装的插件可能被停用：它声明的版本不认新的 DSH 时，DSH 只停用它、不报错（已有的行为）。要告诉他是哪些。能自己装插件的只有桌面端；托管实例里用的人不能自己装，由管理端统一下发（已定）。

本机开发用的状态不用备份：停掉服务，删掉状态目录重来就行（已有），见[发行目录的说明](https://github.com/CavaiLAB/jiangxin/blob/main/distribution/README.md)的「本机状态」。

没有测过的：备份有多大、要多久；托管实例的备份怎么做，这取决于集群用的存储。

## 9 加急

安全修复走加急（已定）。下面怎么做是提议。

- **什么算加急。** 上游修了安全问题，或者修了挡住用的人的严重缺陷，而修复只在更新的版本里。
- **怎么做。** 直接升到带修复的那个版本，哪怕在一条线的中途，哪怕是下一条线。第 6 节的检查一项不省；人工核对只看升级指南里这一段的条目。小范围试用的时间压短。桌面端抬高最低可用版本，前提是第 7.1 节的第一步已经做了。
- **来不及升。** 先用配置补丁把出问题的功能关掉。
- **怎么知道上游修了什么。** 钉的这一版的源码根目录下没有变更日志，也没有专讲安全通告的文件，只能盯发版和升级指南。第 3 节的「每周看一眼上游」就是做这个的。

## 10 升完以后

- **改文档里写着版本号的地方。** `AGENTS.md` 和各目录的说明里都有，核对脚本的清单里「说明里写的现行版本」一类列了出来；再在仓库里把旧的版本号搜一遍，逐处看。现行的说明跟着改。带日期的记录不动：`apps/desktop/docs/` 下对着这一版做的三份盘点与统计，「在某一版上实测」这类句子；还要用的话，对着新版本重做。
- **更新基线。** 第 6 节带基线的几项，差异都有了着落以后，用新版本的结果覆盖基线，和升级的改动一起提交。下一次升级就拿它比。
- **重核两份清单。** [核对过的 DSH 事实](https://github.com/CavaiLAB/jiangxin/blob/main/distribution/docs/dsh-facts.md)不只是改数字：里面每条事实是对着旧标签核的，标「实测」的要在新版本上重跑，出处的路径要对着新标签重看。[接触面清单](https://github.com/CavaiLAB/jiangxin/blob/main/distribution/docs/touchpoints.md)同理。
- **留一份升级记录**（提议）：从哪一版到哪一版，碰到升级指南的哪些条目，各项检查的结果，改了哪些补丁。放在哪没有定。
- **这一篇跟着改。**

## 11 让以后的升级省事一点

这一节是提议。

- **把贴着 DSH 的代码收进一个包。** 直接引用 DSH 内部接口的代码收进一个包（提议名 `dsh-compat`），其余的包只引用它，升级时要核对的东西就集中在这一处。现在分散在三处：发行目录、插件包、桌面壳。
- **把本该是数据的东西挪出去。** 名称与图标现在写在品牌包里，模型的清单现在写在配置补丁里；每次改都要重新打包，每次升级都要重新对。前者提议挪到管理端里维护；后者以后来自平台，已定，怎么送进实例还没有设计。见 [DSH 与企业级平台的对接](09-dsh-integration.md)。
- **把靠取巧的地方逐个根治。** 品牌包的说明给每一处列了根治的办法：打一个很小的源码补丁，或者请上游给一个插槽。

## 12 在哪里

| 主题 | 在哪里 |
|---|---|
| 升级的步骤、配置补丁、启动前检查、外联、基线 | [发行目录的说明](https://github.com/CavaiLAB/jiangxin/blob/main/distribution/README.md) |
| 跟着版本走的地方：清单与核对 | `distribution/scripts/check-dsh-version.mjs`（加 `--list` 列清单） |
| 我们碰到的 DSH 接口、配置行、环境变量和文件 | [接触面清单](https://github.com/CavaiLAB/jiangxin/blob/main/distribution/docs/touchpoints.md) |
| 核对过的 DSH 事实，带出处 | [dsh-facts](https://github.com/CavaiLAB/jiangxin/blob/main/distribution/docs/dsh-facts.md) |
| 品牌包升级时逐条核对什么 | [品牌包的说明](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/brand-theme/README.md) |
| 共享库、插件与构建脚本的说明 | [packages 的说明](https://github.com/CavaiLAB/jiangxin/blob/main/packages/README.md)；[plugins 的说明](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/README.md)；[插件构建工具的说明](https://github.com/CavaiLAB/jiangxin/blob/main/packages/plugin-build/README.md) |
| 桌面壳的验证、打包、接触面 | [桌面壳的说明](https://github.com/CavaiLAB/jiangxin/blob/main/apps/desktop/README.md) |
| 外联检查怎么跑、该看到什么 | [外联检查的说明](https://github.com/CavaiLAB/jiangxin/blob/main/tests/egress/README.md) |
| 源码补丁的写法与检查 | [patches 的说明](https://github.com/CavaiLAB/jiangxin/blob/main/patches/README.md) |
| 钉版本、不改源码的规矩 | [AGENTS.md](https://github.com/CavaiLAB/jiangxin/blob/main/AGENTS.md) |
| DSH 与企业级平台各项对接的现状 | [DSH 与企业级平台的对接](09-dsh-integration.md) |
