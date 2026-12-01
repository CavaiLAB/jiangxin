# 插件开发的两个脚本

写 DSH 插件时用：一条命令起一个装好插件的本机工作区，一条命令从示例复制出一个新插件。都在仓库根目录跑。步骤从头到尾见[快速上手](../../docs/18-quickstart.md)。

| 命令 | 脚本 | 做什么 |
|---|---|---|
| `pnpm run dev:plugin [-- <插件目录>...]` | `workspace.sh start` | 构建插件，装进本机 DSH 实例的配置档，起假模型和 Web 端，打印访问地址。不给目录就装 `examples/hello-plugin` |
| `pnpm run dev:plugin:stop` | `workspace.sh stop` | 按记下的进程号停掉 DSH 和假模型 |
| `bash tools/plugin-dev/workspace.sh status` | `workspace.sh status` | 看在不在跑，再打印一次访问地址 |
| `pnpm run new:plugin -- <名字> [--title <显示名>]` | `new-plugin.mjs` | 把 `examples/hello-plugin` 复制成 `plugins/<名字>`，改好包名、插件 id、接口路径和显示名，再跑 `pnpm install` |

前提：macOS（Apple 芯片）或 Linux arm64，DSH 的原生模块只在这两种平台上核对过；Node 24.9 以上；pnpm；装好了根工作区的依赖（`pnpm install`）和发行目录的依赖（`cd distribution && npm ci --ignore-scripts`）。不需要 Docker，不用真的模型密钥。起工作区不联网；`new:plugin` 最后的 `pnpm install` 要给新包解析依赖，得连得上 npm 源，连不上时 pnpm 重试一阵后失败，新目录留着，连上以后在仓库根目录再跑一次 `pnpm install` 就行。

## `workspace.sh start` 怎么装插件

用的是 DSH 给开发时用的装法：`dsh plugin --profile web add <插件目录>`。DSH 在配置档目录里跑 pnpm，把插件记成指向源码目录的链接，自动套用插件自带的 `cordis.patch.yml`；插件出现在「插件」页里，用户能关掉。改了浏览器一半，重新构建以后 DSH 自己换上新的（按文件修改时间算版本）：正开着的插件页面会关掉，再点侧栏入口就是新的，刷新浏览器也行；构建完马上刷新，偶尔还是旧的，过一两秒再刷新。改了宿主一半或补丁要重启。以前装过、这次没点名的链接会被拿掉，所以换一个插件目录再起，界面里只有这次点名的插件（发行目录自带的品牌包和设备台账样板照旧在）。

正式发行的插件不这样装：从 tarball 装进发行目录，用 `--patch` 挂上，见[发行目录的说明](../../distribution/README.md)的「插件包怎么装进来」。

Web 端照旧经发行目录的启动器 `distribution/bin/jx-dsh` 起，补丁、外联相关的环境变量、启动前检查都是它管。`dsh plugin` 只在配置档目录里跑 pnpm、不启动 DSH，启动器不转发这个子命令，所以脚本直接调它，状态目录照样显式给。装插件时 npm 源指到本机不监听的端口，不联网。

## 状态与端口

| 东西 | 位置或默认值 | 改法 |
|---|---|---|
| 状态目录 | `.dev/plugin-dev/`（仓库忽略 `.dev/`） | `JX_PLUGIN_DEV_STATE` |
| `DSH_HOME`、`DSH_AGENTS_HOME` | 状态目录下的 `home/`、`agents-home/` | 由脚本指定，不用外面的值 |
| 默认工作区 | 状态目录下的 `documents/deepseek-harness/default-workspace/` | — |
| DSH 进程的工作目录 | 状态目录下的 `workspace/` | — |
| 日志 | 状态目录下的 `logs/`：`dsh.log`、`build.log`、`plugin-install.log`、`mock-model.log`、`mock-model-requests.jsonl` | — |
| 进程号 | 状态目录下的 `run/` | — |
| Web 端 | `127.0.0.1:3280` | `JX_PLUGIN_DEV_PORT` |
| 假模型 | `127.0.0.1:3290` | `JX_PLUGIN_DEV_MODEL_PORT` |

端口和 `apps/web/dev.sh`（3180、3190）错开，两边可以同时开。脚本拒绝把状态目录放在家目录本身、`~/.dsh`、`~/.agents` 或 `~/Documents/deepseek-harness` 下：那些是这台机器上用户自己的 DSH 状态。

重来一遍：`pnpm run dev:plugin:stop`，删掉 `.dev/plugin-dev`，再起。

## `new-plugin.mjs` 改了哪些地方

示例里和名字有关的地方都带着 `hello-plugin` 这一段：包名 `@jx/hello-plugin`、插件 id 与面板 id `jx-hello-plugin`、接口路径 `/api/jx-hello-plugin/…`、词典的命名空间 `jx.hello-plugin`。脚本把它们换成新名字，把 `locale/*.json` 的名称和词典里的 `panel`（侧栏入口的名字）换成显示名，在 README 开头加一句来历。页面和接口的内容还是示例的班次交接，自己改。

复制出来的插件马上能过 `pnpm --filter @jx/<名字> check`。提交时把 `plugins/<名字>` 和 `pnpm-lock.yaml` 的变化一起提交。它不进发行目录；要进，照发行目录的说明办。

## 检查

改了 `workspace.sh`，跑 `node tools/check-shell-vars.mjs`，再在 `LANG=zh_CN.UTF-8` 和 `LANG=C` 下各起停一次。
